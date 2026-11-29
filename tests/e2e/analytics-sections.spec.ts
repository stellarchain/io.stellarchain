import { test, expect, type Page, type Request } from "@playwright/test";
import axe from "axe-core";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const family = "Transaction families", exact = "Transaction operation types";
async function choose(page: Page, name: string) {
  if (page.viewportSize()!.width < 1024) await page.getByRole("button", { name: /^Metrics / }).click();
  await page.getByRole("navigation", { name: "Metric sections", exact: true }).getByRole("button", { name: name + " transactions", exact: true }).click();
}
async function checkControlNames(page: Page, context: string) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async context => {
    const engine = (window as unknown as { axe: typeof axe }).axe;
    return (await engine.run(context, { runOnly: { type: "rule", values: ["label-content-name-mismatch"] } })).violations;
  }, context);
  expect(violations).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  await page.route("**/api/horizon/statistics/transactions/types?**", route => {
    const q = new URL(route.request().url()).searchParams, from = q.get("from")!, to = q.get("to")!, taxonomy = q.get("taxonomy"), days = (Date.parse(to) - Date.parse(from)) / 86400000;
    const types = taxonomy === "single-operation-type-v1" ? [{ id: "payment", label: "Payment", family: "payments", operation_codes: ["payment"] }, { id: "mixed", label: "Mixed operations", family: "mixed", operation_codes: [] }] : [{ id: "payments", label: "Payments", operation_codes: ["payment"] }, { id: "mixed", label: "Mixed operations", operation_codes: [] }];
    const counts = (factor: number) => types.map((t, i) => ({ id: t.id, count: (i ? 1 : 3) * factor, successful_count: (i ? 1 : 2) * factor, failed_count: (i ? 0 : 1) * factor }));
    return route.fulfill({ json: { taxonomy, counting_unit: "logical_transaction", fee_bump_policy: "unwrap_inner_transaction_count_once", include_failed: true,
      range: { from: from + "T00:00:00Z", to: to + "T00:00:00Z", complete_day_count: days, expected_day_count: days, granularity: q.get("granularity") }, watermark: { through_ledger: "65492753", closed_at: to + "T00:00:00Z", complete: true, missing_ranges: [], provisional_included: false }, types,
      points: Array.from({ length: days }, (_, i) => ({ start: new Date(Date.parse(from) + i * 86400000).toISOString(), end: new Date(Date.parse(from) + (i + 1) * 86400000).toISOString(), state: "complete", complete_day_count: 1, expected_day_count: 1, transaction_count: 4, successful_transaction_count: 3, failed_transaction_count: 1, operation_count: 7, by_type: counts(1) })),
      summary: { transaction_count: 4 * days, successful_transaction_count: 3 * days, failed_transaction_count: days, operation_count: 7 * days, by_type: counts(days) },
    } });
  });
});

for (const taxonomy of ["operation-family-v1", "single-operation-type-v1"]) {
  test(`existing ${taxonomy} URL opens its own analytical section`, async ({ page }) => {
    const path = "/analytics?metric=transactions%2Ftypes&section=activity" + (taxonomy === "single-operation-type-v1" ? "&taxonomy=" + taxonomy : "");
    const name = taxonomy === "single-operation-type-v1" ? exact : family;
    expect(await (await page.request.get(path)).text()).toContain(`<title>${name} — StellarChain</title>`);
    await page.goto(path);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page).toHaveTitle(name + " — StellarChain");
    await expect(page.locator('[data-slot="aggregate-chart"] [data-slot="card-title"]')).toHaveText(name);
    await expect(page.getByRole("group", { name: taxonomy === "single-operation-type-v1" ? "Transaction counts by exact Stellar operation type over the selected period" : "Transaction counts by operation family over the selected period", exact: true })).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Transaction classification taxonomy", exact: true })).toHaveCount(0);
    await checkControlNames(page, "main");
    if (page.viewportSize()!.width < 1024) await page.getByRole("button", { name: /^Metrics / }).click();
    const nav = page.getByRole("navigation", { name: "Metric sections", exact: true });
    await expect(nav.getByRole("button", { name: family + " transactions", exact: true })).toBeVisible();
    await expect(nav.getByRole("button", { name: exact + " transactions", exact: true })).toBeVisible();
    await expect(nav.getByRole("button", { name: name + " transactions", exact: true })).toHaveAttribute("aria-current", "page");
    if (page.viewportSize()!.width < 1024) await checkControlNames(page, "[role=dialog]");
  });
}

for (const metric of ["transactions/types", "ledgers/history-size"] as const) {
  test(`${metric} shows the UTC partial week with offset-encoded point bounds`, async ({ page }) => {
    const range = { from: "2026-11-09T00:00:00Z", to: "2026-11-11T00:00:00Z", complete_day_count: 2, expected_day_count: 2 };
    const watermark = { through_ledger: "65492753", closed_at: range.to, complete: true };
    const period = { start: "2026-11-08T16:00:00-08:00", end: "2026-11-10T16:00:00-08:00", state: "complete", complete_day_count: 2, expected_day_count: 2 };
    const counts = { transaction_count: 8, successful_transaction_count: 6, failed_transaction_count: 2,
      by_type: [{ id: "payments", count: 8, successful_count: 6, failed_count: 2 }] };
    const response = metric === "transactions/types"
      ? { range, watermark, taxonomy: "operation-family-v1", counting_unit: "logical_transaction",
        fee_bump_policy: "unwrap_inner_transaction_count_once", include_failed: true,
        types: [{ id: "payments", label: "Payments", operation_codes: ["payment"] }],
        points: [{ ...period, ...counts }], summary: counts }
      : { range, watermark, unit: "bytes", representation: "ledger-close-meta-xdr", compression: "none", framing: "raw-unframed-xdr",
        baseline: { baseline_complete: true, baseline_cumulative_bytes: "1000" },
        points: [{ ...period, cumulative_bytes: "1050", added_bytes: "50", ledger_count: 2 }],
        summary: { end_cumulative_bytes: "1050", added_bytes: "50", ledger_count: 2 } };
    await page.route(`**/api/horizon/statistics/${metric}?**`, route => route.fulfill({ json: response }));
    await page.goto(`/analytics/${metric}?range=custom&from=2026-11-09&to=2026-11-10&granularity=1w`);
    const chart = page.locator('[data-slot="aggregate-chart"]');
    await expect(chart.locator('[data-slot="partial-period-badge"]')).toHaveAttribute("aria-label", /2 of 7 UTC days included \(9 Nov – 10 Nov\)/);
    await expect(chart.locator(".partial-period-guide")).toHaveCount(1);
  });
}

test("section changes keep dates, clear incompatible type filters and stay distinct after reload", async ({ page }) => {
  await page.goto("/analytics?metric=transactions%2Ftypes&section=activity&taxonomy=single-operation-type-v1&types=payment&range=7d&granularity=1d");
  await expect(page.getByRole("heading", { name: exact, exact: true })).toBeVisible();
  await choose(page, family);
  await expect(page.getByRole("heading", { name: family, exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/taxonomy=|types=payment/);
  await expect(page).toHaveURL(/range=7d/);
  await choose(page, exact);
  await expect(page.getByRole("heading", { name: exact, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/metric=transactions%2Foperation-types/);
  await page.reload();
  await expect(page.getByRole("heading", { name: exact, exact: true })).toBeVisible();
  await expect(page).toHaveTitle(exact + " — StellarChain");
  const canonical = "/analytics/transactions/operation-types?range=7d";
  expect(await (await page.request.get(canonical)).text()).toContain(`<title>${exact} — StellarChain</title>`);
  await page.goto(canonical);
  await expect(page.getByRole("heading", { name: exact, exact: true })).toBeVisible();
  await choose(page, family);
  await expect(page).toHaveURL(/\/analytics\/transactions\/types\?/);
  await expect(page.getByRole("heading", { name: family, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("the metric directory exposes separate cards with independent deep links", async ({ page }) => {
  await page.goto("/analytics/metrics");
  const first = page.locator('[data-metric-preview="transactions/types"]'), second = page.locator('[data-metric-preview="transactions/operation-types"]');
  await expect(first).toContainText(family); await expect(second).toContainText(exact);
  await expect(first.getByRole("link", { name: "Explore", exact: true })).toHaveAttribute("href", "/analytics/transactions/types");
  await expect(first.getByRole("link", { name: "Explore", exact: true })).toHaveAccessibleDescription(family);
  await expect(second.getByRole("link", { name: "Explore", exact: true })).toHaveAttribute("href", "/analytics/transactions/operation-types");
  await second.getByRole("link", { name: "Explore", exact: true }).click();
  await expect(page.getByRole("heading", { name: exact, exact: true })).toBeVisible();
});

for (const { surface, scope, name, target, heading } of [
  { surface: "summary links", scope: "main", name: "Open ledgers", target: "/ledgers", heading: "Ledgers" },
  { surface: "metric cards", scope: '[data-metric-preview="transactions/types"]', name: "Explore", target: "/analytics/transactions/types", heading: family },
]) {
  test(`metric directory ${surface} wait for navigation intent before prefetching`, async ({ page }) => {
    const isTargetPrefetch = (request: Request) =>
      new URL(request.url()).pathname === target && request.headers()["next-router-prefetch"] === "1";
    let idleRequests = 0;
    page.on("request", request => {
      if (isTargetPrefetch(request)) idleRequests++;
    });

    await page.goto("/analytics/metrics?category=transactions");
    const link = page.locator(scope).getByRole("link", { name, exact: true });
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeInViewport();
    // Leave the visible link idle long enough for Next's viewport prefetch queue.
    await page.waitForTimeout(1000);
    expect(idleRequests).toBe(0);

    const prefetch = page.waitForRequest(isTargetPrefetch);
    await link.focus();
    await expect(link).toBeFocused();
    await prefetch;
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(target);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  });
}
