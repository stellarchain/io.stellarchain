import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const originalBid = { price: "7.0000000", amount: "11.0000000", price_r: { n: 7, d: 1 } };
const conflictingBid = { ...originalBid, price: "99.0000000" };
const correctedBid = { ...originalBid, price: "7.0555556", price_r: { n: 127, d: 18 } };
const book = {
  base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer },
  counter: { asset_type: "native" },
  asks: [{ price: "7.1000000", amount: "12.0000000", price_r: { n: 71, d: 10 } }],
};

test("an idle order book retains its valid snapshot through an inconsistent refresh and retries the same read", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const requests: string[] = [];
  let bid = originalBid;
  await page.route("**/api/horizon/order_book?**", route => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("selling_asset_issuer")).toBe(issuer);
    expect(url.searchParams.get("buying_asset_type")).toBe("native");
    requests.push(url.pathname + url.search);
    return route.fulfill({ json: { ...book, bids: [bid] } });
  });

  await page.goto(`/markets/${encodeURIComponent("USDC:" + issuer)}/XLM`);
  const controls = page.getByRole("radiogroup", { name: "Market terminal panel", exact: true });
  if (await controls.isVisible()) await controls.getByRole("radio", { name: "Order book", exact: true }).click();
  const panel = page.getByRole("region", { name: "Market order book", exact: true });
  const original = panel.getByRole("button", { name: "7.0000000 1.57 11.00", exact: true });
  const conflicting = panel.getByRole("button", { name: "99.0000000 1.57 11.00", exact: true });
  const midpoint = panel.getByText("7.0500000", { exact: true });
  const depth = panel.locator("dl").getByRole("definition");
  const retry = panel.getByRole("button", { name: "Try again", exact: true });
  const error = panel.getByText("Orion returned inconsistent order book prices. Refresh to try again.", { exact: true });
  await expect(original).toBeVisible();
  await expect(midpoint).toBeVisible();
  await expect(depth).toHaveText(["11", "85.2"]);
  expect(requests).toHaveLength(1);
  const exactRequest = requests[0];

  bid = conflictingBid;
  await page.clock.fastForward(10_001);
  await expect.poll(() => requests).toEqual([exactRequest, exactRequest]);
  await expect(conflicting.or(retry)).toBeVisible();
  await expect(original).toBeVisible({ timeout: 2000 });
  await expect(conflicting).toHaveCount(0);
  await expect(midpoint).toBeVisible();
  await expect(depth).toHaveText(["11", "85.2"]);
  await expect(error).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("Showing the last order book loaded. Refresh failed.");

  bid = correctedBid;
  await retry.click();
  await expect.poll(() => requests).toEqual([exactRequest, exactRequest, exactRequest]);
  await expect(error).toHaveCount(0);
  const latest = panel.getByRole("button", { name: "Show latest order book", exact: true });
  await expect(latest).toBeVisible();
  await expect(original).toBeVisible();
  await latest.click();
  const corrected = panel.getByRole("button", { name: "7.0555556 1.56 11.00", exact: true });
  await expect(corrected).toBeVisible();
  await expect(corrected).toHaveAccessibleDescription(/Bid price 7\.0555556\. Exact ratio 127\/18\./);
  await expect(panel.getByText("7.0777778", { exact: true })).toBeVisible();
  await expect(conflicting).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  expect(requests).toEqual([exactRequest, exactRequest, exactRequest]);
});

test("the fill estimate follows the visible order book and separates a partial fill from stale data", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  let bid = originalBid;
  await page.route("**/api/horizon/order_book?**", route => route.fulfill({ json: { ...book, bids: [bid] } }));
  await page.goto(`/markets/${encodeURIComponent("USDC:" + issuer)}/XLM`);
  const controls = page.getByRole("radiogroup", { name: "Market terminal panel", exact: true });
  if (await controls.isVisible()) await controls.getByRole("radio", { name: "Order book", exact: true }).click();
  const panel = page.getByRole("region", { name: "Market order book", exact: true });
  const open = panel.getByRole("button", { name: "Estimate fill", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Estimate a Stellar DEX fill" });
  const amount = dialog.getByRole("textbox", { name: "Amount in USDC" });
  await amount.fill("2");
  await expect(dialog.getByText("14.2000000 XLM", { exact: true })).toBeVisible();
  await dialog.getByRole("radio", { name: "Sell USDC" }).click();
  await expect(dialog.getByText("10.9999995 XLM", { exact: true })).toBeVisible();
  await expect(dialog.getByText("0.4285715 USDC", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Captured levels cover part of this size.")).toBeVisible();

  bid = conflictingBid;
  await page.clock.fastForward(10_001);
  await expect(dialog.getByText("Stale snapshot", { exact: true })).toBeVisible();
  await expect(dialog.getByText("10.9999995 XLM", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});
