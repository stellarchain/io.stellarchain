import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";

test("caller cohort gaps override a completeness claim without hiding reported returns", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  await installScopedRowFixtures(page);
  await page.route(`**/api/orion/contracts/${contract}/cohorts?**`, route => route.fulfill({ json: {
    contract_id: contract,
    coverage: { complete: true, missing_ranges: [{ from_ledger: 65361570, to_ledger: 65361575 }] },
    _embedded: { records: [
      { cohort_start: "2026-11-02", new_callers: 0 },
      { cohort_start: "2026-10-26", new_callers: 10, returns: [{ week: 1, accounts: 3, complete: true }] },
    ] },
  } }));
  await page.goto(`/contracts/${contract}/insights`);
  const table = page.getByRole("table", { name: "Returning caller cohorts", exact: true });
  const missing = table.getByRole("row").filter({ hasText: "2 Nov 2026" });
  await expect(missing.getByRole("cell").nth(1)).toHaveText("—");
  await expect(page.getByRole("status").filter({ hasText: "Partial caller history" })).toBeVisible();
  const observed = table.getByRole("row").filter({ hasText: "26 Oct 2026" });
  await expect(observed.getByRole("cell").nth(1)).toHaveText("10");
  await expect(observed.getByRole("cell").nth(2)).toHaveText("30%");
});

test("7D cohort views omit future-only return columns while All retains reached gaps", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  await installScopedRowFixtures(page);
  await page.route(`**/api/orion/contracts/${contract}/cohorts?**`, route => {
    const all = new URL(route.request().url()).searchParams.get("from") === "2024-02-20";
    return route.fulfill({ json: { contract_id: contract, coverage: { complete: false }, _embedded: { records: [{
      cohort_start: all ? "2024-02-19" : "2026-11-09", new_callers: 10,
      returns: Array.from({ length: 156 }, (_, week) => ({ week, accounts: week ? null : 10, complete: false })),
    }] } } });
  });
  await page.goto(`/contracts/${contract}/insights?range=7`);
  const table = page.getByRole("table", { name: "Returning caller cohorts", exact: true });
  await expect(table.getByRole("columnheader")).toHaveCount(2);
  await page.getByRole("radiogroup", { name: "Analytics period", exact: true }).getByRole("radio", { name: "All history", exact: true }).click();
  await expect(table.getByRole("columnheader")).toHaveCount(144);
  await expect(table.getByRole("columnheader", { name: "W142", exact: true })).toBeAttached();
  await expect(table.locator("tbody tr td")).toHaveCount(144);
});

const chunkStarts = ["2024-02-20", "2025-02-20", "2026-02-21"];
const statsPath = `/api/orion/contracts/${contract}/statistics`;
type HistoryPhase = "initial" | "limited" | "recovered" | "partial";

async function contractDailyFixture(page: Page, retryAfter: string, held?: Promise<void>) {
  await page.clock.install({ time: new Date("2026-11-29T12:00:00Z") });
  await installScopedRowFixtures(page);
  const reads = [0, 0, 0];
  let phase: HistoryPhase = "initial";
  await page.route(`**${statsPath}?**`, async route => {
    const date = new URL(route.request().url()).searchParams.get("from")!;
    const index = chunkStarts.indexOf(date);
    expect(index).toBeGreaterThanOrEqual(0);
    reads[index]++;
    const responsePhase = phase;
    if (index === 1 && (responsePhase === "limited" || responsePhase === "partial")) {
      return route.fulfill({
        status: responsePhase === "limited" ? 429 : 503,
        headers: responsePhase === "limited" ? { "Retry-After": retryAfter } : undefined,
        json: { detail: "Fixture yearly history unavailable" },
      });
    }
    if (index === 2 && responsePhase === "limited" && held) await held;
    const scale = responsePhase === "initial" ? 10 : responsePhase === "limited" ? 100 : 30;
    return route.fulfill({ json: { _embedded: { records: [{ date, invocations: (index + 1) * scale, failed_invocations: 0, unique_callers: 1, complete: true }] } } });
  });
  return { reads, respondWith: (next: HistoryPhase) => { phase = next; } };
}

function callsPanel(page: Page) {
  return page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Calls & outcomes" }) });
}

function recentChunkFinished(page: Page) {
  return page.waitForEvent("requestfinished", {
    timeout: 5000,
    predicate: request => {
      const url = new URL(request.url());
      return url.pathname === statsPath && url.searchParams.get("from") === chunkStarts[2];
    },
  });
}

test("contract daily history holds its chart during a partial rate limit and retries every chunk", async ({ page }) => {
  const held = Promise.withResolvers<void>();
  const { reads, respondWith } = await contractDailyFixture(page, "120", held.promise);
  try {
    await page.goto(`/contracts/${contract}/insights?range=all`);
    const calls = callsPanel(page);
    const chart = calls.getByRole("img", { name: "Daily contract calls, failed calls and distinct callers", exact: true });
    const stale = page.getByText("Some daily history could not be refreshed. Showing the last loaded values.", { exact: true });
    await expect(calls).toContainText("60 calls");
    await expect(chart).toBeVisible();
    expect(reads).toEqual([1, 1, 1]);

    respondWith("limited");
    await page.clock.fastForward(61000);
    const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
    await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
    await dialog.getByRole("button", { name: "Keep browsing", exact: true }).click();
    await expect.poll(() => reads.slice()).toEqual([2, 2, 2]);
    // The limited chunk must settle this refresh while its sibling is still in flight.
    await expect(stale).toBeVisible({ timeout: 3000 });
    await expect(calls).toContainText("60 calls");
    await expect(chart).toBeVisible();
    const received = recentChunkFinished(page);
    held.resolve();
    await received;

    const notice = page.locator('[data-slot="rate-limit-notice"]');
    await Promise.all([
      expect(page.waitForRequest(request => new URL(request.url()).pathname === statsPath, { timeout: 1200 })).rejects.toThrow("Timeout"),
      page.clock.fastForward(61000),
    ]);
    expect(reads).toEqual([2, 2, 2]);
    await expect(notice.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
    respondWith("recovered");
    await page.clock.fastForward(61000);
    expect(reads).toEqual([2, 2, 2]);
    await notice.getByRole("button", { name: "Try again", exact: true }).click();
    await expect.poll(() => reads.slice()).toEqual([3, 3, 3]);
    await expect(calls).toContainText("180 calls");
    await expect(stale).toHaveCount(0);

    respondWith("partial");
    await page.clock.fastForward(61000);
    await expect(calls).toContainText("1 yearly period failed to load from the API; showing the rest.");
    await expect(calls).toContainText("120 calls");
    await expect(notice).toHaveCount(0);
  } finally {
    held.resolve();
  }
});

test("shared contract history retry re-reads warm sibling chunks after a short cooldown", async ({ page }) => {
  const { reads, respondWith } = await contractDailyFixture(page, "7");
  await page.goto(`/contracts/${contract}/insights?range=all`);
  const calls = callsPanel(page);
  await expect(calls).toContainText("60 calls");

  respondWith("limited");
  const received = recentChunkFinished(page);
  await page.clock.fastForward(61000);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  await received;
  expect(reads).toEqual([2, 2, 2]);

  respondWith("recovered");
  await page.clock.fastForward(8000);
  expect(reads).toEqual([2, 2, 2]);
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  // Other chunks completed seconds ago and would otherwise reuse their cache entries.
  await expect.poll(() => reads.slice()).toEqual([3, 3, 3]);
  await expect(calls).toContainText("180 calls");
});

test("contract Insights rejects duplicate and out-of-range days and recovers with exact observations", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await installScopedRowFixtures(page);
  let statsReads = 0, feeReads = 0;
  await page.route(`**${statsPath}?**`, route => {
    const params = new URL(route.request().url()).searchParams;
    expect([params.get("from"), params.get("to")]).toEqual(["2026-11-23", "2026-11-29"]);
    const valid = { date: "2026-11-29", invocations: 10, failed_invocations: 0, unique_callers: 1 };
    return route.fulfill({ json: { _embedded: { records: ++statsReads === 1 ? [valid, { ...valid, invocations: 20 }] : [valid] } } });
  });
  await page.route(`**/api/orion/contracts/${contract}/fees?**`, route => {
    const valid = { date: "2026-11-29", net_charged: "0.1" };
    return route.fulfill({ json: { contract_id: contract, _embedded: { records: ++feeReads === 1 ? [valid, { date: "2026-11-22", net_charged: "2" }] : [valid] } } });
  });
  await page.goto(`/contracts/${contract}/insights?range=7`);
  const calls = callsPanel(page);
  const fees = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Where resource fees go" }) });
  await expect(calls.getByText("Data unavailable", { exact: true })).toBeVisible({ timeout: 3000 });
  await expect(fees.getByText("Data unavailable", { exact: true })).toBeVisible();
  await expect(calls).not.toContainText("30 calls");
  await expect(fees).not.toContainText("2.10 XLM net charged");

  await calls.getByRole("button", { name: "Try again", exact: true }).click();
  await fees.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(calls).toContainText("10 calls");
  await expect(fees).toContainText("0.10 XLM net charged");
  expect([statsReads, feeReads]).toEqual([2, 2]);
});

test("contract Insights leaves invalid numeric observations as gaps", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await installScopedRowFixtures(page);
  await page.route(`**${statsPath}?**`, route => route.fulfill({ json: {
    contract_id: contract,
    _embedded: { records: [
      { date: "2026-11-26", invocations: "12", failed_invocations: "0", unique_callers: "2", instructions: { p50: "50" }, complete: true },
      { date: "2026-11-27", invocations: "7", failed_invocations: "0.5", unique_callers: "0x1", instructions: { p50: "0x20" }, complete: true },
      { date: "2026-11-28", invocations: "1.5", complete: true },
    ] },
  } }));
  await page.route(`**/api/orion/contracts/${contract}/cohorts?**`, route => route.fulfill({ json: {
    contract_id: contract,
    coverage: { complete: true },
    _embedded: { records: [{ cohort_start: "2026-11-16", new_callers: "10", returns: [
      { week: 1, accounts: "0x1", complete: true },
    ] }] },
  } }));
  await page.goto(`/contracts/${contract}/insights?range=7`);
  await expect(callsPanel(page).getByText("Call count unavailable", { exact: true })).toBeVisible();
  await expect(callsPanel(page)).toContainText("Distinct callers: 1 of 3 days not indexed yet");
  const footprint = page.locator('[data-slot="card"]').filter({ has: page.locator('[data-slot="card-title"]', { hasText: "Execution footprint" }) });
  await expect(footprint).toContainText("1 of 3 days not indexed yet");
  const cohorts = page.getByRole("table", { name: "Returning caller cohorts", exact: true });
  const cohort = cohorts.getByRole("row").filter({ hasText: "16 Nov 2026" });
  await expect(cohort.getByRole("cell").nth(1)).toHaveText("10");
  await expect(cohort.getByRole("cell").nth(2)).toHaveText("—");
});

test("contract cohort conflicts leave gaps regardless of row order", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await installScopedRowFixtures(page);
  const records = [
    { cohort_start: "2026-11-02", new_callers: "10", returns: [
      { week: 1, accounts: "0", complete: true },
      { week: 1, accounts: "2", complete: true },
      { week: 2, accounts: "3", complete: true },
    ] },
    { cohort_start: "2026-11-02", returns: [
      { week: 2, accounts: null, complete: false },
      { week: 3, accounts: "4", complete: false },
    ] },
    { cohort_start: "2026-11-09", new_callers: "5", returns: [{ week: 1, accounts: "1", complete: true }] },
    { cohort_start: "2026-11-09", new_callers: "6", returns: [{ week: 1, accounts: "1", complete: true }] },
  ];
  let reverse = false;
  await page.route(`**/api/orion/contracts/${contract}/cohorts?**`, route => {
    const observations = reverse
      ? records.toReversed().map(row => ({ ...row, returns: row.returns.toReversed() }))
      : records;
    return route.fulfill({ json: {
      contract_id: contract, coverage: { complete: true }, _embedded: { records: observations },
    } });
  });
  const table = page.getByRole("table", { name: "Returning caller cohorts", exact: true });
  const verified = table.getByRole("row").filter({ hasText: "2 Nov 2026" });
  const conflict = table.getByRole("row").filter({ hasText: "9 Nov 2026" });
  const check = async () => {
    await expect(verified).toHaveCount(1);
    await expect(verified.getByRole("cell")).toHaveText(["2 Nov 2026", "10", "—", "30%", "40%*"]);
    await expect(conflict).toHaveCount(1);
    await expect(conflict.getByRole("cell")).toHaveText(["9 Nov 2026", "—", "—", "—", "—"]);
  };
  await page.goto(`/contracts/${contract}/insights`);
  await check();
  reverse = true;
  await page.reload();
  await check();
});

async function deferredCexHistory(page: Page) {
  await installScopedRowFixtures(page);
  const common = { asset: { stellar_asset: "native", symbol: "XLM" }, quote: {
    usd: { price: .2, last_updated_at: "2026-11-15T12:00:00Z" }, btc: { price: .000002, last_updated_at: "2026-11-15T12:00:00Z" },
  }, sync: { stale: false } };
  await page.route("**/api/orion/prices/cex/latest", route => route.fulfill({ json: common }));
  let release!: () => void, began!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { began = resolve; });
  const reads: string[] = [];
  await page.route("**/api/orion/prices/cex/candles?**", async route => {
    const url = new URL(route.request().url());
    reads.push(url.search);
    const cursor = url.searchParams.has("cursor"), time = Date.parse(cursor ? "2026-11-11" : "2026-11-12") / 1000;
    const next = new URL(url.pathname.replace("/api/orion", "") + url.search, "https://pubnet.stellarchain.io");
    next.searchParams.set("cursor", String(time));
    if (!cursor) { began(); await waiting; }
    await route.fulfill({ json: { ...common, coverage: { from: "2026-11-11T00:00:00Z", through: "2026-11-12T23:59:59Z", complete: true, interval: "1d", quote: "USD", total_records: 2 },
      _embedded: { records: [{ timestamp: new Date(time * 1000).toISOString(), unix_ts: time, time_close: new Date((time + 86400 - 1) * 1000).toISOString(), interval: "1d", quote: "USD", open: .1, high: .2, low: .05, close: .15 }] },
      ...(!cursor ? { _links: { next: { href: next.toString() } } } : {}) } });
  });
  return { release, ready, reads };
}

test("unmounting CEX history cancels queued pages without canceling its shared first read", async ({ page }) => {
  const { release, ready, reads } = await deferredCexHistory(page);
  await page.goto("/analytics?section=prices&price_range=all&price_interval=1d");
  await ready;
  await page.getByRole("navigation", { name: "Footer workspace", exact: true }).getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page).toHaveURL("/");
  release();
  await page.waitForTimeout(250);
  expect(reads).toHaveLength(1);
});

for (const mode of ["paused", "hidden"] as const) {
  test(`CEX continuation waits while ${mode} and resumes the same history`, async ({ page }) => {
    await page.addInitScript(() => {
      let hidden = false;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      Object.assign(window, { setHistoryHidden(value: boolean) { hidden = value; document.dispatchEvent(new Event("visibilitychange")); } });
    });
    const { release, ready, reads } = await deferredCexHistory(page);
    await page.goto("/analytics?section=prices&price_range=all&price_interval=1d");
    await ready;
    const live = page.getByRole("switch", { name: "Live updates", exact: true });
    if (mode === "paused") await live.click();
    else await page.evaluate(() => (window as unknown as { setHistoryHidden(value: boolean): void }).setHistoryHidden(true));
    release();
    await page.waitForTimeout(250);
    expect(reads).toHaveLength(1);
    if (mode === "paused") await live.click();
    else await page.evaluate(() => (window as unknown as { setHistoryHidden(value: boolean): void }).setHistoryHidden(false));
    await expect.poll(() => reads.length).toBe(2);
    await expect(page.locator('[data-slot="cex-price-chart"]')).toContainText("2 candles");
  });
}

test("CEX All fits its oldest candle and preserves an inspected viewport on refresh", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  await installScopedRowFixtures(page);
  const common = { asset: { stellar_asset: "native", symbol: "XLM" }, quote: {
    usd: { price: .2, last_updated_at: "2026-11-15T12:00:00Z" }, btc: { price: .000002, last_updated_at: "2026-11-15T12:00:00Z" },
  }, sync: { stale: false } };
  await page.route("**/api/orion/prices/cex/latest", route => route.fulfill({ json: common }));
  let count = 4483, reads = 0;
  const start = Date.parse("2014-08-05") / 1000;
  await page.route("**/api/orion/prices/cex/candles?**", route => {
    reads++;
    const records = Array.from({ length: count }, (_, index) => ({ timestamp: new Date((start + index * 86400) * 1000).toISOString(), unix_ts: start + index * 86400,
      time_close: new Date((start + (index + 1) * 86400 - 1) * 1000).toISOString(), interval: "1d", quote: "USD", open: .1, high: .2, low: .05, close: .15 }));
    return route.fulfill({ json: { ...common, coverage: { from: records[0].timestamp, through: records.at(-1)!.time_close, complete: true, interval: "1d", quote: "USD", total_records: records.length }, _embedded: { records } } });
  });
  await page.goto("/analytics?section=prices&price_range=all&price_interval=1d");
  const chart = page.locator('[data-slot="cex-price-chart"]');
  const range = chart.locator('[data-slot="cex-visible-range"]');
  await expect(range).toContainText("5 Aug 2014");
  const initial = await range.innerText();
  const canvas = chart.locator('[data-slot="cex-candle-canvas"]');
  const { width, height } = (await canvas.boundingBox())!;
  // Let Playwright scroll and hit-test the chart before sending the wheel event.
  await canvas.hover({ position: { x: width - 80, y: height / 2 } });
  await page.mouse.wheel(0, -500);
  await expect.poll(() => range.innerText()).not.toBe(initial);
  const inspected = await range.innerText(), before = reads;
  count++;
  await page.clock.fastForward(300001);
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect(chart).toContainText("4,484 candles");
  await expect(range).toHaveText(inspected);
  await chart.getByRole("button", { name: "Reset zoom", exact: true }).click();
  await expect(range).toContainText("5 Aug 2014");
});

test("contract All includes older cohorts and identifies partial caller history", async ({ page }) => {
  await installScopedRowFixtures(page);
  const reads: URL[] = [];
  await page.route(`**/api/orion/contracts/${contract}/cohorts?**`, route => {
    const url = new URL(route.request().url());
    reads.push(url);
    return route.fulfill({ json: {
      contract_id: contract,
      coverage: { complete: false, reason: "historical_caller_backfill_incomplete" },
      _embedded: { records: Array.from({ length: 26 }, (_, index) => ({
        cohort_start: new Date(Date.parse("2024-02-19") + index * 7 * 86400000).toISOString().slice(0, 10),
        new_callers: 10, returns: [{ week: 0, accounts: 10, complete: true }, { week: 1, accounts: 3, complete: true }],
      })) },
    } });
  });
  await page.goto(`/contracts/${contract}/insights`);
  await page.getByRole("radiogroup", { name: "Analytics period", exact: true }).getByRole("radio", { name: "All history", exact: true }).click();
  await expect.poll(() => reads.some(url => url.searchParams.get("from") === "2024-02-20" && url.searchParams.get("periods") === "156")).toBe(true);
  const panel = page.locator('[data-slot="card"]').filter({ has: page.getByText("Do accounts come back?", { exact: true }) });
  await expect(panel).toContainText("Partial caller history");
  await expect(panel.getByRole("table", { name: "Returning caller cohorts", exact: true }).locator("tbody tr")).toHaveCount(12);
  await panel.getByRole("button", { name: "Next cohort page", exact: true }).click();
  await panel.getByRole("button", { name: "Next cohort page", exact: true }).click();
  await expect(panel).toContainText("19 Feb 2024");
  await expect(panel.getByRole("button", { name: "Next cohort page", exact: true })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
});

test("CEX All follows continuation and retains earlier candles in its data table", async ({ page }) => {
  await installScopedRowFixtures(page);
  const quote = { usd: { price: 0.2, last_updated_at: "2026-11-15T12:00:00Z" }, btc: { price: 0.000002, last_updated_at: "2026-11-15T12:00:00Z" } };
  const common = { asset: { stellar_asset: "native", symbol: "XLM" }, quote, sync: { stale: false } };
  await page.route("**/api/orion/prices/cex/latest", route => route.fulfill({ json: common }));
  const start = Date.parse("2014-08-05") / 1000;
  const candles = Array.from({ length: 6 }, (_, index) => ({ timestamp: new Date((start + index * 86400) * 1000).toISOString(), unix_ts: start + index * 86400,
    time_close: new Date((start + (index + 1) * 86400 - 1) * 1000).toISOString(), interval: "1d", quote: "USD", open: .1, high: .2, low: .05, close: .15, volume: 1 }));
  const reads: string[] = [];
  await page.route("**/api/orion/prices/cex/candles?**", route => {
    const url = new URL(route.request().url());
    reads.push(url.search);
    const older = url.searchParams.has("cursor");
    const next = new URL(url.pathname.replace("/api/orion", "") + url.search, "https://pubnet.stellarchain.io");
    next.searchParams.set("cursor", String(candles[3].unix_ts));
    return route.fulfill({ json: { ...common, coverage: { from: candles[0].timestamp, through: candles[5].time_close, complete: true, interval: "1d", quote: "USD" },
      _embedded: { records: older ? candles.slice(0, 3) : candles.slice(3) }, ...(!older ? { _links: { next: { href: next.toString() } } } : {}) } });
  });
  await page.goto("/analytics?section=prices&price_range=all&price_interval=1d");
  const chart = page.locator('[data-slot="cex-price-chart"]');
  await expect(chart).toContainText("6 candles");
  expect(reads.some(query => query.includes("cursor="))).toBe(true);
  await chart.getByRole("button", { name: "View price data", exact: true }).click();
  await expect(chart.getByRole("table", { name: "XLM OHLC price data", exact: true }).locator("tbody tr")).toHaveCount(6);
  await expect(chart.getByRole("table", { name: "XLM OHLC price data", exact: true })).toContainText("5 Aug 2014");
});
