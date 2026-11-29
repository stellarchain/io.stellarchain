import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const counterIssuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const pair = "/markets/" + encodeURIComponent("USDC:" + issuer) + "/" + encodeURIComponent("PAIR0:" + counterIssuer);
const operation = "281277472639975425";
const exactAmount = "9007199254740993.0000001";
const trade = {
  id: operation + "-3", paging_token: operation + "-3",
  base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer,
  counter_asset_type: "credit_alphanum12", counter_asset_code: "PAIR0", counter_asset_issuer: counterIssuer,
  base_amount: exactAmount, counter_amount: "7.0000001", price: { n: "70000001", d: "10000000" },
  base_is_seller: true, ledger_close_time: "2026-11-14T12:00:00Z", trade_type: "orderbook",
  _links: { operation: { href: "https://pubnet.stellarchain.io/operations/" + operation } },
};

test("trade amount tooltips retire when their compact market panel hides", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/trades?**", route => route.fulfill({ json: { _embedded: { records: [trade] } } }));
  await page.addInitScript((exact) => {
    const attachedOnHide: boolean[] = [];
    let wasShown = false;
    new MutationObserver(() => {
      const panel = document.querySelector('[aria-label="Market recent trades"]')?.parentElement;
      const hidden = panel?.classList.contains("hidden");
      if (wasShown && hidden) {
        attachedOnHide.push([...document.querySelectorAll('[data-slot="tooltip-content"]')]
          .some(node => node.textContent?.includes(exact)));
      }
      wasShown = !!panel && !hidden;
    }).observe(document, { attributes: true, attributeFilter: ["class"], childList: true, subtree: true });
    Object.assign(window, { attachedOnHide });
  }, exactAmount);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(pair + "?market_panel=trades");
  const panels = page.getByRole("radiogroup", { name: "Market terminal panel", exact: true });
  const chart = panels.getByRole("radio", { name: "Chart", exact: true });
  const trades = panels.getByRole("radio", { name: "Trades", exact: true });
  const amount = page.getByRole("button", { name: "Trade amount 9.007199e+15 USDC", exact: true });
  const tip = page.locator('[data-slot="tooltip-content"]').filter({ hasText: exactAmount });
  const hideSamples = () => page.evaluate(() => (window as unknown as { attachedOnHide: boolean[] }).attachedOnHide);
  await expect(amount).toBeVisible();
  await amount.evaluate(element => Object.assign(window, { heldTradeTrigger: element }));
  await amount.focus();
  await expect(amount).toBeFocused();
  await expect(amount).toHaveAccessibleDescription(new RegExp(exactAmount.replace(".", "\\.")));
  await expect(tip).toBeVisible();

  // URL navigation can hide the panel without moving pointer focus before the commit.
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.delete("market_panel");
    history.replaceState(null, "", url);
  });
  await expect(chart).toBeChecked();
  await expect.poll(async () => (await hideSamples()).length).toBe(1);
  expect(await hideSamples()).toEqual([false]);

  await trades.click();
  await expect(amount).toBeVisible();
  expect(await amount.evaluate(element => element === (window as unknown as { heldTradeTrigger: Element }).heldTradeTrigger)).toBe(true);
  await expect(tip).toHaveCount(0);
  await trades.focus();
  await amount.focus();
  await expect(tip).toBeVisible();
  await chart.click();
  await expect(chart).toBeChecked();
  await expect.poll(async () => (await hideSamples()).length).toBe(2);
  expect(await hideSamples()).toEqual([false, false]);
  await expect(tip).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(amount).toBeVisible();
  const historyLink = page.getByRole("link", { name: "Trade history", exact: true });
  await historyLink.focus();
  await amount.focus();
  await expect(amount).toBeFocused();
  await expect(tip).toBeVisible();
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    await historyLink.focus();
    await expect(tip).toHaveCount(0);
    await amount.tap();
    await expect(tip).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("trade amount focus survives a wide layout change before tooltip activation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/trades?**", route => route.fulfill({ json: { _embedded: { records: [trade] } } }));
  await page.addInitScript(() => {
    const query = "(min-width: 64rem)";
    const matchMedia = window.matchMedia.bind(window);
    const actual = matchMedia(query), reported = matchMedia(query);
    let released = false;
    // CSS still responds to the viewport while the terminal's JavaScript view is held.
    Object.defineProperty(reported, "matches", { get: () => released && actual.matches });
    window.matchMedia = pattern => pattern === query ? reported : matchMedia(pattern);
    Object.assign(window, { releaseMarketWidth() {
      released = true;
      reported.dispatchEvent(new Event("change"));
    } });
  });

  await page.goto(pair + "?market_panel=trades");
  const amount = page.getByRole("button", { name: "Trade amount 9.007199e+15 USDC", exact: true });
  const tip = page.locator('[data-slot="tooltip-content"]').filter({ hasText: exactAmount });
  const focusAmount = () => amount.evaluate(element => element.focus({ preventScroll: true }));
  await expect(amount).toBeVisible();
  await focusAmount();
  await expect(tip).toBeVisible();
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.delete("market_panel");
    history.replaceState(null, "", url);
  });
  await expect(amount).toBeHidden();
  await expect(tip).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(amount).toBeVisible();
  // WebKit can retain the amount's focus while its compact panel is hidden.
  const historyLink = page.getByRole("link", { name: "Trade history", exact: true });
  await historyLink.evaluate(element => element.focus({ preventScroll: true }));
  await expect(historyLink).toBeFocused();
  await focusAmount();
  await expect(amount).toBeFocused();
  await expect(tip).toHaveCount(0);
  const wideRead = page.waitForRequest(request => new URL(request.url()).pathname === "/api/horizon/order_book");
  await page.evaluate(() => (window as unknown as { releaseMarketWidth: () => void }).releaseMarketWidth());
  await wideRead;
  await expect(amount).toBeFocused();
  await expect(tip).toBeVisible({ timeout: 4000 });
  await expect(amount).toHaveAccessibleDescription(new RegExp(exactAmount.replace(".", "\\.")));
});
