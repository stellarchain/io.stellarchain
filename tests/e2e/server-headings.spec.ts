import { expect, test } from "@playwright/test";

// The list pages read the URL's search params, so their body renders in the
// browser. Their heading must not wait for it. With every script bundle
// blocked, only the prerendered HTML and React's inline swap can paint, and
// each page must already show its own heading and orientation.
const pages: [route: string, heading: string][] = [
  ["/transactions", "Transactions"],
  ["/operations", "Operations"],
  ["/ledgers", "Ledgers"],
  ["/accounts", "Rich list"],
  ["/assets", "Stellar assets"],
  ["/contracts", "Contract leaderboard"],
  ["/liquidity-pools", "Liquidity pools"],
  ["/claimable-balances", "Claimable balances"],
  ["/search", "Search Stellar"],
];

for (const [route, heading] of pages) {
  test(`${route} shows its heading without its script bundles`, async ({ page }) => {
    let blocked = 0;
    await page.route(/\/_next\/static\/.*\.js(\?|$)/, request => {
      blocked += 1;
      return request.abort();
    });
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(page.locator("[data-slot=page-header] p")).not.toBeEmpty();
    expect(blocked).toBeGreaterThan(0);
  });
}
