import { errors, test, expect } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

for (const { query, name, metric } of [
  { query: "section=constructor", name: "Direct payments", metric: "payments/direct" },
  { query: "section=assets&metric=unknown", name: "Trades", metric: "markets/trades" },
]) {
  test(`unsupported Analytics selection uses the ${name} default in the page and breadcrumb`, async ({ page }) => {
    await installScopedRowFixtures(page);
    const reads = new Set<string>();
    await page.route("**/api/horizon/statistics", route => route.fulfill({ json: { _embedded: { records: [
      { id: "payments/direct", category: "payments", metric: "direct", key: "direct", unit: "operations", dimensions: [] },
      { id: "markets/trades", category: "markets", metric: "trades", key: "trades", unit: "trades", dimensions: [] },
    ] } } }));
    await page.route(/\/api\/horizon\/statistics\/(?:payments\/direct|markets\/trades)\?/, route => {
      reads.add(new URL(route.request().url()).pathname.split("/statistics/")[1]);
      return route.fulfill({ json: { _embedded: { records: [] }, has_more: false } });
    });
    await page.goto(`/analytics?${query}`);
    await expect(page.getByRole("heading", { name: new RegExp(`^${name}`) })).toBeVisible({ timeout: 5000 });
    const crumb = page.getByRole("navigation", { name: "Breadcrumb", exact: true });
    await expect(crumb.locator('[aria-current="page"]')).toHaveText(name, { timeout: 3000 });
    await expect.poll(() => [...reads]).toEqual([metric]);
  });
}

test("an unsupported Analytics category cannot open a fixed metric route", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/analytics/constructor/unknown");
  await expect(page.getByRole("heading", { name: "Page not found", exact: true })).toBeVisible({ timeout: 5000 });
});

test("retry re-reads every page of an inconsistent daily history", async ({ page }) => {
  await installScopedRowFixtures(page);
  const reads = new Map<string, number>();
  let firstPage: string | undefined;
  await page.route("**/api/horizon/statistics/payments/direct?**", route => {
    const before = new URL(route.request().url()).searchParams.get("before")!;
    firstPage ??= before;
    const head = before === firstPage;
    const attempt = (reads.get(before) ?? 0) + 1;
    reads.set(before, attempt);
    const inconsistent = !head && attempt === 1;
    const timestamp = new Date(Date.parse(before) - (inconsistent ? 0 : 86400000)).toISOString();
    return route.fulfill({
      json: { _embedded: { records: [{ timestamp, value: "7", complete: true }] }, has_more: head },
    });
  });
  await page.goto("/analytics?range=all&metric=payments%2Fdirect");
  const failure = page.getByRole("alert").filter({ hasText: "inconsistent history page" });
  await expect(failure).toBeVisible();
  expect([...reads.values()]).toEqual([1, 1]);
  await failure.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => [...reads.values()], { timeout: 3000 }).toEqual([2, 2]);
  await expect(failure).toHaveCount(0);
});

for (const mode of ["paused", "hidden", "unmounted"] as const) {
  test(`daily analytics history stops queued reads while ${mode}`, async ({ page }) => {
    await installScopedRowFixtures(page);
    if (mode === "hidden") {
      await page.addInitScript(() => {
        Object.defineProperty(document, "hidden", {
          get: () => document.documentElement?.hasAttribute("data-test-hidden"),
        });
      });
    }
    const gate = Promise.withResolvers<void>();
    const history = /\/api\/horizon\/statistics\/payments\/direct\?/;
    let started = 0;
    await page.route(history, async route => {
      const first = ++started === 1;
      const before = new URL(route.request().url()).searchParams.get("before")!;
      const timestamp = new Date(Date.parse(before) - 86400000).toISOString();
      if (first) await gate.promise;
      await route.fulfill({
        json: { _embedded: { records: [{ timestamp, value: "7", complete: true }] }, has_more: first },
      });
    });
    await page.goto("/analytics?range=all&metric=payments%2Fdirect");
    await expect.poll(() => started).toBe(1);
    const live = page.getByRole("switch", { name: "Live updates", exact: true });
    const hidden = (value: boolean) => page.evaluate(state => {
      document.documentElement.toggleAttribute("data-test-hidden", state);
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
    if (mode === "paused") {
      await live.click();
      await expect(live).toHaveAttribute("aria-checked", "false");
    } else if (mode === "hidden") {
      await hidden(true);
    } else {
      await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
      await expect(page).toHaveURL("/");
    }
    const firstResponse = page.waitForResponse(history);
    const unexpected = page.waitForRequest(history, { timeout: 1000 }).catch((error: unknown) => {
      if (error instanceof errors.TimeoutError) return null;
      throw error;
    });
    gate.resolve();
    expect(await (await firstResponse).finished()).toBeNull();
    expect(await unexpected).toBeNull();
    expect(started).toBe(1);

    if (mode === "unmounted") return;
    if (mode === "paused") await live.click();
    else await hidden(false);
    await expect.poll(() => started).toBe(2);
  });
}

test("hour inspection keeps keyboard selection and weekday context in its viewport", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/statistics/network/activity-hours?**", route => {
    const query = new URL(route.request().url()).searchParams;
    const from = query.get("from")!, to = query.get("to")!;
    const weekdays = Array<number>(7).fill(0);
    for (let date = new Date(from); date < new Date(to); date.setUTCDate(date.getUTCDate() + 1)) weekdays[(date.getUTCDay() + 6) % 7]++;
    const days = weekdays.reduce((total, count) => total + count, 0), sparse = days > 700;
    const cells = Array.from({ length: 168 }, (_, index) => {
      const hours = weekdays[Math.floor(index / 24)], total = sparse ? Number(index === 22) : 30 * hours;
      return {
        weekday: Math.floor(index / 24) + 1, hour: index % 24,
        total_count: total, successful_count: sparse ? total : 20 * hours, failed_count: sparse ? 0 : 10 * hours,
        complete_hour_count: hours, expected_hour_count: hours, mean_count_per_hour: (total / hours).toFixed(9), state: "complete",
      };
    });
    return route.fulfill({ json: {
      range: { from: from + "T00:00:00Z", to: to + "T00:00:00Z", complete_day_count: days, expected_day_count: days, complete_hour_count: days * 24, expected_hour_count: days * 24 },
      watermark: { through_ledger: 65300000, closed_at: to + "T00:00:00Z", complete: true, missing_ranges: [], provisional_included: false },
      measure: "operations", timezone: "UTC", include_failed: true, cells,
      summary: { total_count: sparse ? 1 : days * 24 * 30, successful_count: sparse ? 1 : days * 24 * 20, failed_count: sparse ? 0 : days * 24 * 10, mean_per_hour: sparse ? (1 / (days * 24)).toFixed(12) : "30.00" },
    } });
  });
  await page.goto("/analytics/network/activity-hours?range=7d");
  const metric = page.locator('[data-aggregate-id="network/activity-hours"]');
  const chart = page.getByRole("group", { name: /^Average operations by weekday and UTC hour/ });
  await expect(chart).toBeVisible();
  const hour = page.getByRole("combobox", { name: "Activity UTC hour", exact: true });
  await hour.click();
  await page.getByRole("option", { name: "23:00 UTC", exact: true }).click();
  await expect(hour).toBeFocused();
  const selected = chart.getByRole("button", { name: /^Mon 23:00 UTC/ });
  await selected.focus();
  await expect(selected).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/hour=22/);
  const next = chart.getByRole("button", { name: /^Mon 22:00 UTC/ });
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("aria-pressed", "true");
  await expect(hour).toContainText("22:00 UTC");
  await expect(metric.getByRole("status")).toContainText("30 / hour");
  const target = (await next.boundingBox())!;
  expect(target.width).toBeGreaterThanOrEqual(24);
  expect(target.height).toBeGreaterThanOrEqual(24);
  const viewport = (await chart.locator("..").boundingBox())!;
  const weekday = (await chart.getByText("Mon", { exact: true }).boundingBox())!;
  expect(weekday.x).toBeGreaterThanOrEqual(viewport.x);
  expect(weekday.x + weekday.width).toBeLessThanOrEqual(viewport.x + viewport.width);
  expect(target.x).toBeGreaterThanOrEqual(weekday.x + weekday.width);
  expect(target.x + target.width).toBeLessThanOrEqual(viewport.x + viewport.width + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

  await page.goto("/analytics/network/activity-hours?range=10y&weekday=0&hour=22");
  await expect(metric.getByRole("status")).toContainText("0.00192 / hour");
  await expect(chart.getByRole("button", { name: /^Mon 22:00 UTC, 0\.00192 average operations/ })).toHaveAttribute("aria-pressed", "true");
  await expect(metric.getByRole("definition").filter({ hasText: /^0\.0000114$/ })).toBeVisible();
});

test("the date range picker shows every preset without hidden scrolling", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route("**/api/horizon/statistics/payments/direct?**", route => route.fulfill({ json: { _embedded: { records: [] }, has_more: false } }));
  await page.goto("/analytics?metric=payments%2Fdirect&range=30d");
  const trigger = page.getByRole("button", { name: /^Analytical date range/ }).first();
  const presets = page.getByRole("radiogroup", { name: "Analytical range", exact: true });
  await expect(async () => {
    await trigger.click();
    await expect(presets).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
  // Nine presets on rows of four: the track grows to show them all instead of scrolling inside 32px.
  expect(await presets.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0);
  for (const name of ["24H", "7D", "30D", "90D", "1Y", "2Y", "5Y", "10Y", "All history"]) {
    await expect(presets.getByRole("radio", { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  await expect(presets.getByRole("radio", { name: "30D", exact: true })).toHaveAttribute("aria-checked", "true");
  await presets.getByRole("radio", { name: "1Y", exact: true }).click();
  await expect(page).toHaveURL(/[?&]range=1y(&|$)/);
  await expect(presets).not.toBeVisible();
});
