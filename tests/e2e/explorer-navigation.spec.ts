import { expect, test, type Locator } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const sidebar = [
  ["Overview", "/"],
  ["Transactions", "/transactions"],
  ["Ledgers", "/ledgers"],
  ["Operations", "/operations"],
  ["Payments", "/payments"],
  ["Effects", "/effects"],
  ["Network status", "/network"],
  ["Validators", "/validators"],
  ["Accounts", "/accounts"],
  ["Assets", "/assets"],
  ["Soroban contracts", "/contracts"],
  ["Directory", "/directory"],
  ["Markets", "/markets"],
  ["Converter", "/convert"],
  ["Liquidity pools", "/liquidity-pools"],
  ["Claimable balances", "/claimable-balances"],
  ["Analytics", "/analytics"],
  ["All metrics", "/analytics/metrics"],
  ["Watchlist", "/watchlist"],
  ["Tools", "/tools"],
];

const workspaceFooter = [
  ["Overview", "/"],
  ["Analytics", "/analytics"],
  ["All metrics", "/analytics/metrics"],
  ["Watchlist", "/watchlist"],
  ["Tools", "/tools"],
];

const exploreFooter = [
  ["Transactions", "/transactions"],
  ["Ledgers", "/ledgers"],
  ["Accounts", "/accounts"],
  ["Assets", "/assets"],
  ["Markets", "/markets"],
  ["Soroban contracts", "/contracts"],
  ["Network status", "/network"],
  ["Validators", "/validators"],
  ["Directory", "/directory"],
];

const quick = [
  ["Overview", "/"],
  ["Transactions", "/transactions"],
  ["Assets", "/assets"],
  ["Markets", "/markets"],
];

async function expectLinks(area: Locator, expected: string[][]) {
  await expect.poll(() => area.getByRole("link").evaluateAll((links) => links.map((link) => [
    link.textContent?.trim(), link.getAttribute("href"),
  ]))).toEqual(expected);
}

test("the shell keeps ordered destinations, footer links and the most specific active route", async ({ page, isMobile }) => {
  await installScopedRowFixtures(page);
  await page.goto("/analytics/metrics");

  if (isMobile) {
    const quickNavigation = page.getByRole("navigation", { name: "Quick navigation" });
    await expectLinks(quickNavigation, quick);
    await expect(quickNavigation.getByRole("button", { name: "Menu", exact: true })).toHaveAttribute("data-active", "true");
    await page.getByRole("button", { name: "Open navigation" }).click();
  }

  const primary = page.getByRole("navigation", { name: isMobile ? "Mobile navigation" : "Primary navigation", exact: true });
  await expectLinks(primary, sidebar);
  const analytics = primary.getByRole("link", { name: "Analytics", exact: true });
  const metrics = primary.getByRole("link", { name: "All metrics", exact: true });
  await expect(metrics).toHaveAttribute("aria-current", "page");
  if (isMobile) {
    await expect(metrics).toHaveAttribute("data-active", "true");
    await expect(analytics).toHaveAttribute("data-active", "false");
    await page.getByRole("button", { name: "Close navigation" }).click();
  } else {
    const activeClass = /(?:^|\s)text-heading(?:\s|$)/;
    await expect(metrics).toHaveClass(activeClass);
    await expect(analytics).not.toHaveClass(activeClass);
  }

  await expectLinks(page.getByRole("navigation", { name: "Footer workspace" }), workspaceFooter);
  await expectLinks(page.getByRole("navigation", { name: "Footer explore" }), exploreFooter);
});
