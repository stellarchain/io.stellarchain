import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

// Requirements:
// 1. An account opens on one year of activity, drawn as a calendar, from one bounded read; the URL stays clean.
// 2. Choosing 1Y leaves the period out of the URL; other periods are written; links that name a period still open it.
// 3. The two history charts are 288px tall (they were 408px), share a row where there is room, and a year's days are not stretched tall.
// 4. On a phone the year's calendar scrolls, opening on the newest week.

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const path = "/accounts/" + account;
const DAY = 86400000;

/** Serves the account and both history reads as complete, verifiable aggregates; returns the windows read. */
async function history(page: Page, earliestCoverage: Record<string, unknown> = { complete: true }, earliestTime = "2022-01-01T12:00:00Z") {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  await page.route(`**/api/orion/accounts/${account}`, route => route.fulfill({ json: {
    account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580,
    balances: [{ asset_type: "native", balance: "100.0000001" }], thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 }, flags: {}, signers: [], data: {},
  } }));
  await page.route(`**/api/orion/accounts/${account}/operations?**`, route => new URL(route.request().url()).searchParams.get("order") === "asc"
    ? route.fulfill({ json: { coverage: earliestCoverage, _embedded: { records: [{ created_at: earliestTime }] } } }) : route.fallback());
  const reads: { kind: string; from: string; to: string }[] = [];
  for (const kind of ["activity", "value-history"]) {
    await page.route(`**/api/orion/accounts/${account}/${kind}?**`, route => {
      const url = new URL(route.request().url()), from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      reads.push({ kind, from, to });
      const dates = Array.from({ length: (Date.parse(to) - Date.parse(from)) / DAY }, (_, i) => new Date(Date.parse(from) + i * DAY).toISOString().slice(0, 10));
      const state = (date: string) => (date === "2026-11-15" ? "open" : "complete");
      const common = {
        account_id: account, network: "stellar-mainnet", definition_version: kind === "activity" ? "account-operations-v1" : "classic-account-value-v1",
        range: { from, to, timezone: "UTC", granularity: "day", ...(kind === "activity" ? { include_failed: true } : { quote: "USDC" }) },
        snapshot: { ledger: 65361580, closed_at: "2026-11-15T12:00:00Z", computed_at: "2026-11-15T12:00:01Z" },
        coverage: { status: "complete", gaps: [] },
      };
      if (kind === "value-history") return route.fulfill({ json: {
        ...common, quote_asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", method: { holdings: "classic-account-balances", prices: "daily-dex-vwap", max_price_carry_days: 7 },
        buckets: dates.map(date => ({ date, state: state(date), value: "1.000000000000000001", priced_value: "1.000000000000000001", balance_coverage: "complete", held_asset_count: 1, priced_asset_count: 1, carried_price_count: 0, oldest_price_date: date })),
      } });
      // Every third UTC day has two operations in one transaction, so the calendar has active days.
      const buckets = dates.map(date => {
        const n = (Date.parse(date) / DAY) % 3 === 0 ? 2 : 0;
        return { date, state: state(date), operation_count: n, successful_operation_count: n, failed_operation_count: 0, transaction_count: n / 2 };
      });
      const sum = (key: "operation_count" | "successful_operation_count" | "failed_operation_count" | "transaction_count") => buckets.reduce((total, bucket) => total + bucket[key], 0);
      return route.fulfill({ json: {
        ...common, buckets,
        summary: { operation_count: sum("operation_count"), successful_operation_count: sum("successful_operation_count"), failed_operation_count: 0, transaction_count: sum("transaction_count"), active_day_count: buckets.filter(bucket => bucket.operation_count > 0).length },
      } });
    });
  }
  return reads;
}

const preset = (page: Page, name: string) => page.getByRole("radio", { name: name + " account history", exact: true });

test("an unsupported account tab opens the default Activity panel", async ({ page }) => {
  await history(page);
  const url = path + "?tab=constructor&activity_range=30";
  await page.goto(url);
  const tabs = page.getByRole("tablist", { name: "Account sections", exact: true });
  await expect(tabs.getByRole("tab", { name: "Activity", exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 5000 });
  await expect(page.getByRole("region", { name: "Account history", exact: true })).toBeVisible();
  await expect(page).toHaveURL(url);
});

test("a legacy activity hour keeps its dated snapshot when the day is blank", async ({ page }) => {
  await history(page);
  const operationRead = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === `/api/orion/accounts/${account}/operations` && url.searchParams.get("limit") === "200";
  });
  await page.goto(path + "?activity_range=30&op_day=&op_hour=2026-11-07T23&op_ledger=65361580");
  await expect(page.getByRole("button", { name: "Clear selected date" })).toBeVisible();
  const { searchParams } = new URL((await operationRead).url());
  expect(Object.fromEntries(searchParams)).toMatchObject({
    from: "2026-11-07", to: "2026-11-08", through_ledger: "65361580",
  });
});

test("the activity filter badge reflects the effective origin choice", async ({ page }) => {
  await history(page);
  await page.goto(path + "?activity_range=30&op_origin=legacy");
  const filters = page.getByRole("group", { name: "Quick filters", exact: true });
  await expect(filters.getByRole("radio", { name: /^All/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Filter activity", exact: true })).toBeVisible({ timeout: 3500 });
  await filters.getByRole("radio", { name: /^By others/ }).click();
  await expect(page.getByRole("button", { name: "Filter activity · 1 active", exact: true })).toBeVisible();
});

test("an empty older activity page describes its window and can return to recent rows", async ({ page }) => {
  await history(page);
  const cursor = "225392032494755867";
  await page.route(url => url.pathname === `/api/orion/accounts/${account}/operations` &&
    url.searchParams.get("cursor") === cursor && url.searchParams.get("limit") === "200",
  route => route.fulfill({ json: { has_more: false, _embedded: { records: [] } } }));

  await page.goto(`${path}?operations_cursor=${cursor}`);
  const activity = page.getByRole("region", { name: "Recent activity", exact: true });
  await expect(activity.getByText("This account has no operations in the returned history.", { exact: true })).toBeVisible();
  await expect(activity.getByText("No activity in this window", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Back to latest", exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(activity.locator('[data-slot="operation-activity-row"]').first()).toBeVisible();
});

test("selecting an activity day clears a legacy ledger and cursor but retains chart and spam preferences", async ({ page }) => {
  await history(page);
  const firstRead = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === `/api/orion/accounts/${account}/operations` && url.searchParams.get("limit") === "200";
  });
  await page.goto(path + "?activity_range=30&activity_chart=bars&spam=show&op_ledger=65361580&operations_cursor=280000000000000000");
  const { searchParams } = new URL((await firstRead).url());
  expect(searchParams.get("cursor")).toBe("280000000000000000");
  expect(searchParams.has("through_ledger")).toBe(false);
  const activityFilters = page.getByRole("button", { name: "Filter activity", exact: true });
  await expect(activityFilters).toBeVisible();
  await activityFilters.click();
  await page.getByLabel("Day · UTC", { exact: true }).fill("2026-11-07");
  await expect(page).toHaveURL(/op_day=2026-11-07(&|$)/);
  const next = new URL(page.url()).searchParams;
  expect(Object.fromEntries(next)).toEqual({
    activity_range: "30", activity_chart: "bars", spam: "show", op_day: "2026-11-07",
  });
});

test("the Open balances link preserves account activity preferences", async ({ page }) => {
  await history(page);
  const preferences = { activity_range: "30", activity_chart: "bars", spam: "show" };
  await page.goto(path + "?" + new URLSearchParams({ ...preferences, q: "old balance filter" }));
  const balances = page.getByRole("link", { name: "Open balances", exact: true });
  const href = await balances.getAttribute("href");
  await balances.click();
  await expect(page).toHaveURL(url => url.searchParams.get("tab") === "holdings");
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ ...preferences, tab: "holdings" });
  expect(href).toBe(path + "?" + new URLSearchParams({ ...preferences, tab: "holdings" }));

  const activity = page.getByRole("tab", { name: "Activity", exact: true });
  if (await activity.isVisible()) await activity.click();
  else {
    await page.getByRole("button", { name: "More account sections", exact: true }).click();
    await page.getByRole("menuitem", { name: "Activity", exact: true }).click();
  }
  await expect(preset(page, "30D")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Bars", exact: true })).toHaveAttribute("aria-checked", "true");
});

/** Cells of the history boards that no widget covers. */
const holes = (page: Page) => page.getByRole("region", { name: "Account history", exact: true }).evaluate(region => {
  let empty = 0;
  for (const board of region.querySelectorAll<HTMLElement>(".bento")) {
    const style = getComputedStyle(board), cols = style.gridTemplateColumns.split(" ").length, rows = style.gridTemplateRows.split(" ").length;
    const box = board.getBoundingClientRect(), gap = parseFloat(style.columnGap), width = (box.width - (cols - 1) * gap) / cols, height = (box.height - (rows - 1) * gap) / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = box.left + c * (width + gap) + width / 2, y = box.top + r * (height + gap) + height / 2;
      if (![...board.children].some(child => { const b = child.getBoundingClientRect(); return b.width > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom; })) empty++;
    }
  }
  return empty;
});

/** The drawn size of a day in the calendar. */
async function daySize(page: Page) {
  const day = page.locator("[data-calendar-day]").first();
  return { width: Number(await day.getAttribute("width")), height: Number(await day.getAttribute("height")) };
}

test("an account opens on one year of activity, drawn as a calendar from one bounded read", async ({ page }) => {
  const reads = await history(page);
  await page.goto(path);
  await expect(preset(page, "1Y")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Calendar", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-calendar-day]")).toHaveCount(365);
  await expect(page.locator('[data-calendar-day="2026-11-15"]')).toHaveAttribute("data-provisional", "true");
  await expect(page.locator('[data-slot="activity-calendar-legend"]')).toBeVisible();
  await page.waitForLoadState("networkidle");
  const activity = reads.filter(read => read.kind === "activity");
  expect(activity).toEqual([{ kind: "activity", from: "2025-11-16", to: "2026-11-16" }]);
  await expect(page).not.toHaveURL(/activity_range/);
});

test("period choices keep the one-year default out of the URL and named periods still open", async ({ page }) => {
  const reads = await history(page);
  await page.goto(path + "?activity_range=all");
  await expect(preset(page, "All")).toHaveAttribute("aria-checked", "true");
  // All reads the whole history, year by year, from the account's first operation.
  await expect.poll(() => reads.filter(read => read.kind === "activity" && read.from < "2023-01-01").length).toBeGreaterThan(0);
  await preset(page, "30D").click();
  await expect(page).toHaveURL(/activity_range=30(&|$)/);
  await expect(preset(page, "30D")).toHaveAttribute("aria-checked", "true");
  await preset(page, "1Y").click();
  await expect(page).not.toHaveURL(/activity_range/);
  await expect(preset(page, "1Y")).toHaveAttribute("aria-checked", "true");
  await preset(page, "All").click();
  await expect(page).toHaveURL(/activity_range=all/);
  await page.goto(path + "?activity_range=365&activity_chart=calendar");
  await expect(preset(page, "1Y")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("[data-calendar-day]")).toHaveCount(365);
});

test("All account charts do not start at a partial earliest operation", async ({ page }) => {
  const reads = await history(page, { complete: true, truncated: true });
  await page.goto(path + "?activity_range=all");
  await expect(preset(page, "All")).toHaveAttribute("aria-checked", "true");
  for (const kind of ["activity", "value-history"]) {
    await expect.poll(() => reads.filter(read => read.kind === kind).map(read => read.from).sort()[0]).toBe("2015-09-30");
  }
});

test("All account charts request the UTC day of the earliest operation", async ({ page }) => {
  const reads = await history(page, { complete: true }, "2026-11-02T00:30:00+02:00");
  await page.goto(path + "?activity_range=all");
  await expect(preset(page, "All")).toHaveAttribute("aria-checked", "true");
  for (const kind of ["activity", "value-history"]) {
    await expect.poll(() => reads.find(read => read.kind === kind)?.from).toBe("2026-11-01");
  }
});

test("account value keeps the neighboring day when a DEX conversion day is ambiguous", async ({ page }) => {
  await history(page);
  const previous = "2026-11-14", latest = "2026-11-15";
  await page.route("**/api/orion/prices/cex/candles?**", route => {
    const { searchParams } = new URL(route.request().url());
    return route.fulfill({ json: {
      asset: { stellar_asset: "native", symbol: "XLM" },
      quote: { usd: { price: 0.15, last_updated_at: latest + "T12:00:00Z" }, btc: { price: 0.000002, last_updated_at: latest + "T12:00:00Z" } },
      sync: { stale: false },
      coverage: { from: searchParams.get("from") + "T00:00:00Z", through: latest + "T23:59:59Z", complete: false, interval: "1d", quote: "USD" },
      _embedded: { records: [previous, latest].map(day => ({
        timestamp: day + "T00:00:00Z", unix_ts: Date.parse(day) / 1000, time_close: day + "T23:59:59Z",
        interval: "1d", quote: "USD", open: 0.15, high: 0.15, low: 0.15, close: 0.15,
      })) },
    } });
  });
  const row = (day: string, value: string) => ({
    timestamp: day + "T00:00:00Z", complete: day === previous,
    breakdown: [{ base_asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", counter_asset: "native", value }],
  });
  await page.route("**/api/orion/statistics/markets/vwap?**", route => route.fulfill({ json: {
    _embedded: { records: [row(latest, "10"), row(latest, "30"), row(previous, "10")] },
  } }));
  await page.goto(path + "?activity_range=30");
  const value = page.getByRole("region", { name: "Account value over time", exact: true });
  await expect(value.getByRole("group", { name: /Daily account value in USD\. 1 of 30 days valued/ })).toBeVisible();
  await expect(value.locator('[title$="USD estimated"]')).toHaveCount(0);
});

test("the history charts are short, tile the board and keep a year's days from stretching tall", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Board widths are a desktop layout");
  await history(page);
  for (const width of [1920, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(path);
    await expect(page.locator("[data-calendar-day]")).toHaveCount(365);
    const activity = (await page.locator("article", { has: page.getByRole("region", { name: "Account activity charts", exact: true }) }).boundingBox())!;
    const value = (await page.locator("article", { has: page.getByRole("region", { name: "Account value over time", exact: true }) }).boundingBox())!;
    expect(Math.round(activity.height)).toBe(288);
    expect(Math.round(value.height)).toBe(288);
    // Six columns hold both charts in one row; four put Value, widened to the row, beneath.
    if (width === 1920) expect(Math.round(value.y)).toBe(Math.round(activity.y));
    else expect(value.y).toBeGreaterThanOrEqual(activity.y + activity.height);
    expect(await holes(page)).toBe(0);
    const day = await daySize(page);
    expect(day.height).toBeLessThanOrEqual(day.width * 1.25);
    if (width === 1920) expect(day.width).toBeLessThanOrEqual(day.height * 1.25);
  }
});

test("on a phone the year's calendar opens on the newest week", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Scrolling the calendar is a phone layout");
  await history(page);
  await page.goto(path);
  const newest = page.locator('[data-calendar-day="2026-11-15"]');
  await expect(newest).toBeAttached();
  const scroller = newest.locator("xpath=ancestor::div[1]");
  await expect.poll(() => scroller.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
  await expect.poll(() => scroller.evaluate(element => element.scrollWidth - element.clientWidth - element.scrollLeft)).toBeLessThanOrEqual(1);
  const day = await daySize(page);
  expect(day.height).toBeLessThanOrEqual(day.width * 1.3);
  expect(await holes(page)).toBe(0);
});
