import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const id = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const path = `/liquidity-pools/${id}`;
const apiPath = `/liquidity_pools/${id}/trades`;
const tradeEndpoint = `**/api/horizon${apiPath}?**`;

function trade(operation: string, leg = 0) {
  const token = `${operation}-${leg}`;
  return {
    id: token, paging_token: token, trade_type: "liquidity_pool", base_liquidity_pool_id: id,
    base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer,
    base_amount: "1234.1234567", counter_asset_type: "native", counter_amount: "900719925474.0992001",
    price: { n: "9007199254740992001", d: "12341234567" }, base_is_seller: true,
    ledger_close_time: "2026-11-29T08:33:20Z", _links: { operation: { href: `/operations/${operation}` } },
  };
}

async function installPool(page: Page) {
  await installScopedRowFixtures(page);
  await page.route(`**/api/horizon/liquidity_pools/${id}`, route => route.fulfill({ json: {
    id, type: "constant_product", fee_bp: 30, total_trustlines: "1", total_shares: "80.0000000",
    reserves: [{ asset: "native", amount: "10.0000000" }, { asset: `USDC:${issuer}`, amount: "80.0000000" }],
    last_modified_ledger: 65485009, last_modified_time: "2026-11-15T02:51:27Z",
  } }));
  await page.route("**/api/horizon/prices/cex/latest", route => route.fulfill({ json: {
    asset: { stellar_asset: "native", symbol: "XLM" }, sync: { stale: false },
    quote: {
      usd: { price: 0.2, last_updated_at: "2026-11-29T08:33:20Z" },
      btc: { price: 0.000002, last_updated_at: "2026-11-29T08:33:20Z" },
    },
  } }));
}

test("pool trades retain evidence and paginate past an unverified path leg", async ({ page }) => {
  await installPool(page);
  const head = trade("282312589822808065", 1);
  const otherLeg = { ...trade("282312589822808065"), counter_asset_type: "credit_alphanum4", counter_asset_code: "SHH", counter_asset_issuer: issuer };
  const otherIssuer = { ...trade("282312589822808064"), base_asset_issuer: "GAYCCWKECNGDRHYU3UTREBD2XLC3CUQN6FV22TKM4WCQER3IWR7TF5CY" };
  const older = trade("282312589822803001");
  const cursors: (string | null)[] = [];
  let overlap = true;
  const next = (token: string) => ({ next: { href: `https://pubnet.stellarchain.io${apiPath}?order=desc&cursor=${token}` } });
  await page.route(tradeEndpoint, route => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("order")).toBe("desc");
    const cursor = url.searchParams.get("cursor");
    cursors.push(cursor);
    if (cursor === otherLeg.paging_token && overlap) {
      overlap = false;
      return route.fulfill({ json: {
        _embedded: { records: [head, otherIssuer] }, _links: next(otherIssuer.paging_token),
      } });
    }
    return route.fulfill({ json: cursor === null ? {
      coverage: { complete: true, truncated: true }, _embedded: { records: [head, otherLeg] },
      _links: next(otherLeg.paging_token),
    } : cursor === otherLeg.paging_token ? {
      _embedded: { records: [otherIssuer] }, _links: next(otherIssuer.paging_token),
    } : { has_more: false, _embedded: { records: [older] } } });
  });
  await page.goto(`${path}?pool_ops=liquidity`);
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  expect(cursors).toEqual([]);
  const tab = page.getByRole("tab", { name: "Trades" });
  await tab.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${path}?pool_ops=liquidity&tab=trades`);
  const view = page.getByRole("region", { name: "Pool trades", exact: true });
  await expect(view).toContainText("Orion reports incomplete execution coverage", { timeout: 3000 });
  await expect(view).toContainText("1 source row could not be verified");
  const table = view.getByRole("table", { name: "Pool executions" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("row").nth(1)).toContainText("900,719,925,474.0992001");
  await expect(table.getByRole("row").nth(1)).toContainText("1,234.1234567");
  const exactPrice = table.getByRole("button", { name: "Show exact execution price" });
  await expect(exactPrice).toHaveAccessibleDescription("12341234567 / 9007199254740992001 USDC per XLM");
  await exactPrice.click();
  await expect(page.getByRole("dialog", { name: "Exact execution price" })).toHaveText("12341234567 / 9007199254740992001 USDC per XLM");
  await page.keyboard.press("Escape");
  await expect(exactPrice).toBeFocused();
  await expect(table.getByRole("link", { name: `Open trade operation ${head.id.split("-")[0]}` })).toHaveAttribute("href", `/operations/${head.id.split("-")[0]}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await view.getByRole("button", { name: "Load more trades" }).click();
  await expect(view).toContainText("non-advancing pool trade continuation");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(view).toContainText("1 source row could not be verified");
  await view.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(view).toContainText("2 source rows could not be verified");
  await expect(table.getByRole("row")).toHaveCount(2);
  await view.getByRole("button", { name: "Load more trades" }).click();
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText(head.id.split("-")[0]);
  await expect(table.getByRole("row").nth(2)).toContainText(older.id.split("-")[0]);
  await expect(view.getByRole("button", { name: "Load more trades" })).toHaveCount(0);
  expect(cursors).toEqual([null, otherLeg.paging_token, otherLeg.paging_token, otherIssuer.paging_token]);
  await page.reload();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(table.getByRole("row")).toHaveCount(2);
});

test("pool trades distinguish unavailable history from an empty retained window", async ({ page }) => {
  await installPool(page);
  let unavailable = true;
  await page.route(tradeEndpoint, route => unavailable
    ? route.fulfill({ status: 501, json: { detail: "Pool executions unavailable" } })
    : route.fulfill({ json: { _embedded: { records: [] } } }));
  await page.goto(`${path}?tab=trades`);
  const view = page.getByRole("region", { name: "Pool trades", exact: true });
  await expect(view).toContainText("501");
  await expect(view).not.toContainText("No trades returned");
  unavailable = false;
  await view.getByRole("button", { name: "Try again" }).click();
  await expect(view).toContainText("No trades returned");
  await expect(view).toContainText("Orion does not report complete historical execution coverage");
});
