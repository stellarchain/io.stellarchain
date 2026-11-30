import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

test("overview defers a below-fold payment plot and keeps its controls keyboard reachable", async ({ page }) => {
  await installScopedRowFixtures(page);
  const { width } = page.viewportSize()!;
  await page.setViewportSize({ width, height: 600 });
  const shortcutPrefetches: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/assets/XLM") shortcutPrefetches.push(request.url());
  });
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await page.route("**/api/horizon/statistics/payments?**", route => route.fulfill({ json: {
    _embedded: { records: [{ timestamp: yesterday + "T00:00:00Z", direct: 31, path: 2, complete: true }] },
  } }));
  await page.goto("/");
  const activity = page.getByRole("region", { name: "Payment activity", exact: true });
  const analytics = activity.getByRole("link", { name: "Open analytics", exact: true });
  await expect(analytics).toBeVisible();
  await expect(activity).toContainText("1 of 30 days available");
  await page.waitForLoadState("networkidle");
  expect(shortcutPrefetches).toHaveLength(0);
  const bytes = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter(entry => entry.name.includes("/_next/") && entry.name.split("?")[0].endsWith(".js"))
    .reduce((sum, entry) => sum + (entry as PerformanceResourceTiming).encodedBodySize, 0));
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(width < 768 ? 675_000 : 740_000);
  const plot = activity.getByRole("group", { name: /^Payment operations per UTC day/ });
  await expect(plot).toHaveCount(0);
  const before = (await activity.boundingBox())!;

  await analytics.focus();
  await expect(plot).toBeVisible();
  await expect(analytics).toBeFocused();
  expect((await activity.boundingBox())!.height).toBeCloseTo(before.height, 0);
});

test("Overview success gauge retains the observed ledger total and link", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/");
  const gauge = page.getByRole("article", { name: "Execution success rate", exact: true });
  await expect(gauge).toContainText("1 failed of 100");
  await expect.poll(async () => (await gauge.ariaSnapshot()).replace(/\s/g, "")).toContain("99.0%");
  const paths = gauge.locator("svg[viewBox='0 0 100 56'] path");
  await expect(paths).toHaveCount(2);
  await expect.poll(() => paths.last().evaluate(path =>
    Math.round(Number.parseFloat(getComputedStyle(path).strokeDashoffset) * 10),
  )).toBe(Math.round(Math.PI * 40 * 0.01 * 10));
  const link = gauge.getByRole("link", { name: "Open failed transactions", exact: true });
  await expect(link).toHaveAttribute("href", "/transactions?result=failed");
  await link.focus();
  await expect(link).toBeFocused();
});

test("Explore shortcuts each take one Tab stop and open with Enter", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const xlmPrefetches: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/assets/XLM" && request.headers()["next-router-prefetch"] === "1") {
      xlmPrefetches.push(request.url());
    }
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-settled", "");
  await page.waitForLoadState("networkidle");
  expect(xlmPrefetches).toHaveLength(0);

  const explore = page.getByRole("article", { name: "Explore Stellar", exact: true });
  const search = explore.getByRole("button", { name: /^Search an address/ });
  await search.focus();
  for (const name of ["XLM", "Assets", "Soroban", "Analytics"]) {
    const shortcut = explore.getByRole("link", { name, exact: true });
    await page.keyboard.press("Tab");
    await expect(shortcut).toBeFocused({ timeout: 2000 });
    expect(await shortcut.evaluate(link => link.matches(":focus-visible"))).toBe(true);
  }
  await expect.poll(() => xlmPrefetches.length).toBeGreaterThan(0);
  await expect(page).toHaveURL(url => url.pathname === "/");

  await search.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(url => url.pathname === "/assets/XLM");
  await expect(page.getByRole("heading", { name: "Stellar Lumens", exact: true })).toBeVisible();
});

test("overview panels align their rows and retain keyboard previews", async ({ page }) => {
  await installScopedRowFixtures(page);
  // Seven synthetic ledgers match the seven transactions in the fixture's live
  // window. Different success totals must not change the collapsed row height.
  const ledgers = Array.from({ length: 7 }, (_, index) => ({
    id: (index + 1).toString(16).padStart(64, "f"),
    hash: (index + 1).toString(16).padStart(64, "f"),
    sequence: 65361580 - index,
    paging_token: String(65361580 - index),
    closed_at: "2026-11-07T23:25:42Z",
    successful_transaction_count: 99 + index,
    failed_transaction_count: index % 2,
    operation_count: 100 + index,
    base_fee_in_stroops: 100,
    base_reserve_in_stroops: 5000000,
    protocol_version: 23,
    max_tx_set_size: 1000,
    total_coins: "100000000000.0000000",
    fee_pool: "1.0000000",
    _links: {},
  }));
  await page.route("**/api/horizon/ledgers?**", async route => {
    if (route.request().headers().accept?.includes("text/event-stream")) {
      await route.fallback();
      return;
    }
    await route.fulfill({ json: { _embedded: { records: ledgers }, _links: {}, has_more: false } });
  });
  await page.goto("/");
  const transactions = page.getByRole("region", { name: "Latest transactions", exact: true });
  const finalized = page.getByRole("region", { name: "Latest ledgers", exact: true });
  const transactionRows = transactions.locator('[data-slot="transaction-activity-row"]');
  const ledgerRows = finalized.locator('[data-slot="ledger-activity-row"]');
  await expect(transactionRows).toHaveCount(7);
  await expect(ledgerRows).toHaveCount(7);
  await page.evaluate(() => document.fonts.ready);

  const left = (await transactions.boundingBox())!;
  const right = (await finalized.boundingBox())!;
  expect(left.width).toBeCloseTo(right.width, 0);
  for (let index = 0; index < 7; index++) {
    const transaction = (await transactionRows.nth(index).boundingBox())!;
    const ledger = (await ledgerRows.nth(index).boundingBox())!;
    expect(transaction.height).toBeCloseTo(ledger.height, 0);
    if (page.viewportSize()!.width >= 1024) expect(transaction.y).toBeCloseTo(ledger.y, 0);
  }
  if (page.viewportSize()!.width >= 1024) {
    expect(left.y).toBeCloseTo(right.y, 0);
    expect(left.height).toBeCloseTo(right.height, 0);
    const transactionFooter = (await transactions.locator('[data-slot="card-footer"]').boundingBox())!;
    const ledgerFooter = (await finalized.locator('[data-slot="card-footer"]').boundingBox())!;
    expect(transactionFooter.y).toBeCloseTo(ledgerFooter.y, 0);
  } else {
    expect(right.y).toBeGreaterThanOrEqual(left.y + left.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(transactions.getByRole("link", { name: "Browse history" })).toHaveAttribute("href", "/transactions?history=1");
  await expect(transactions.getByRole("link", { name: "View all", exact: true })).toHaveAttribute("href", "/transactions?view=records");
  await expect(finalized.getByRole("link", { name: "Browse history" })).toHaveAttribute("href", "/ledgers?history=1");
  await expect(finalized.getByRole("link", { name: "View all", exact: true })).toHaveAttribute("href", "/ledgers?view=records");
  await expect(transactionRows.first().locator('[data-slot="activity-source"]')).toBeVisible();

  const transactionPreview = transactionRows.first().getByRole("button", { name: /^Preview transaction/ });
  await transactionPreview.focus();
  await page.keyboard.press("Enter");
  await expect(transactionRows.first().getByRole("region", { name: "Transaction details", exact: true })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(transactionPreview).toHaveAttribute("aria-expanded", "false");

  const ledgerPreview = ledgerRows.first().getByRole("button", { name: /^Preview ledger/ });
  await ledgerPreview.focus();
  await page.keyboard.press("Enter");
  await expect(ledgerRows.first().getByRole("region", { name: "Ledger details", exact: true })).toBeVisible();
  await expect(ledgerRows.first().getByRole("link", { name: "Full ledger" })).toHaveAttribute("href", "/ledgers/65361580");
});
