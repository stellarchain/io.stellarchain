import { test, expect } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const issuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";

test("cold ledger records stay within the initial JavaScript budget", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.goto("/ledgers/65361580");
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  // These fixtures use finite polling and no persistent worker/stream requests.
  await page.waitForLoadState("networkidle");
  const bytes = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter(entry => entry.name.includes("/_next/") && entry.name.split("?")[0].endsWith(".js"))
    .reduce((sum, entry) => sum + (entry as PerformanceResourceTiming).encodedBodySize, 0));
  expect(bytes).toBeGreaterThan(0);
  expect(bytes).toBeLessThan(650_000);
});

test("workspace navigation warms a destination on keyboard intent", async ({ page }) => {
  await installScopedRowFixtures(page);
  const analyticsReads: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/analytics") analyticsReads.push(request.url());
  });
  await page.goto("/ledgers/65361580");
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(analyticsReads).toHaveLength(0);
  await page.getByRole("navigation", { name: "Footer workspace" }).getByRole("link", { name: "Analytics", exact: true }).focus();
  await expect.poll(() => analyticsReads.length).toBeGreaterThan(0);
});

for (const suspension of ["hidden", "paused"] as const) {
  test(`account activity suspends its stream and queued refresh while ${suspension}`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install();
    // The SDK uses a fetch-based EventSource, so hold a real ReadableStream
    // open and observe its abort signal rather than replacing window.EventSource.
    await page.addInitScript(`
      let auditHidden = false;
      Object.defineProperty(document, "hidden", { get: () => auditHidden });
      Object.defineProperty(document, "visibilityState", { get: () => auditHidden ? "hidden" : "visible" });
      window.auditVisibility = value => { auditHidden = value; document.dispatchEvent(new Event("visibilitychange")); };
      window.auditStreams = [];
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = new URL(typeof input === "string" ? input : input.url ?? String(input), location.origin);
        if (url.pathname.includes("/accounts/") && url.pathname.endsWith("/operations") && new Headers(init?.headers).get("accept")?.includes("text/event-stream")) {
          const record = { closed: false };
          window.auditStreams.push(record);
          const stream = new ReadableStream({ start(controller) { record.controller = controller; }, cancel() { record.closed = true; } });
          init?.signal?.addEventListener("abort", () => { record.closed = true; try { record.controller.close(); } catch {} });
          return Promise.resolve(new Response(stream, { headers: { "content-type": "text/event-stream" } }));
        }
        return originalFetch(input, init);
      };
      window.auditEmit = () => window.auditStreams.filter(s => !s.closed).forEach(s => s.controller.enqueue(new TextEncoder().encode(
        'id: 999999999999999999\\ndata: ' + JSON.stringify({ id: "999999999999999999", paging_token: "999999999999999999", type: "payment", source_account: "${account}", transaction_hash: "a".repeat(64), created_at: "2026-11-07T23:25:43Z", _links: {} }) + '\\n\\n'
      )));
    `);
    await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: {
      account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580,
      balances: [{ asset_type: "native", balance: "100.0000000" }],
      thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
      flags: {}, signers: [], data: {}, num_sponsored: 0, num_sponsoring: 0,
    } }));
    let reads = 0;
    page.on("request", request => {
      if (new URL(request.url()).pathname === `/api/horizon/accounts/${account}/operations`) reads++;
    });
    const streams = () => page.evaluate(() => (window as unknown as { auditStreams: { closed: boolean }[] }).auditStreams.filter(s => !s.closed).length);
    await page.goto(`/accounts/${account}?tab=activity`);
    await expect(page.locator('[data-slot="operation-activity-row"]').first()).toBeVisible();
    await expect.poll(streams).toBe(1);
    await page.evaluate(() => (window as unknown as { auditEmit: () => void }).auditEmit());
    await page.clock.runFor(1100);
    const visibility = (hidden: boolean) => page.evaluate(value => {
      (window as unknown as { auditVisibility: (value: boolean) => void }).auditVisibility(value);
    }, hidden);
    if (suspension === "hidden") await visibility(true);
    else await page.getByRole("switch", { name: "Live updates" }).click();
    await expect.poll(streams).toBe(0);
    const suspendedReads = reads;
    await page.clock.runFor(3000);
    expect(reads).toBe(suspendedReads);
    if (suspension === "hidden") await visibility(false);
    else await page.getByRole("switch", { name: "Live updates" }).click();
    await expect.poll(streams).toBe(1);
    await page.clock.runFor(3000);
    await expect.poll(() => reads).toBeGreaterThan(suspendedReads);
  });
}

for (const suspension of ["hidden", "paused"] as const) {
  test(`account quote queues suspend while ${suspension} and resume unfinished work`, async ({ page }) => {
    await installScopedRowFixtures(page);
    await page.clock.install();
    await page.addInitScript(`
      let auditHidden = false;
      Object.defineProperty(document, "hidden", { get: () => auditHidden });
      Object.defineProperty(document, "visibilityState", { get: () => auditHidden ? "hidden" : "visible" });
      window.auditVisibility = value => {
        auditHidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      };
    `);
    await page.route("**/api/horizon/statistics/markets/vwap?**", route =>
      route.fulfill({ json: { _embedded: { records: [] } } }));
    await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: {
      account_id: account, sequence: "1", subentry_count: 4, last_modified_ledger: 65361580,
      balances: [
        { asset_type: "native", balance: "100.0000000" },
        ...["AAA", "BBB", "CCC", "DDD"].map(asset_code => ({
          asset_type: "credit_alphanum4", asset_code, asset_issuer: issuer, balance: "1.0000000",
        })),
      ],
      thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
      flags: {}, signers: [], data: {}, num_sponsored: 0, num_sponsoring: 0,
    } }));
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const reads: string[] = [];
    let completed = 0;
    await page.route("**/api/horizon/trade_aggregations?**", async route => {
      reads.push(route.request().url());
      await gate;
      // Empty native quotes would ordinarily trigger a second USDC read.
      await route.fulfill({ json: { _embedded: { records: [] } } });
      completed++;
    });
    await page.goto(`/accounts/${account}?tab=technical`);
    await expect.poll(() => reads.length).toBe(2);
    const visibility = (hidden: boolean) => page.evaluate(value => {
      (window as unknown as { auditVisibility: (hidden: boolean) => void }).auditVisibility(value);
    }, hidden);
    if (suspension === "hidden") await visibility(true);
    else await page.getByRole("switch", { name: "Live updates" }).click();
    release();
    await expect.poll(() => completed).toBeGreaterThanOrEqual(2);
    await page.clock.fastForward(30_001);
    expect(reads).toHaveLength(2);
    if (suspension === "hidden") await visibility(false);
    else await page.getByRole("switch", { name: "Live updates" }).click();
    await expect.poll(() => reads.length).toBe(8);
    for (const code of ["AAA", "BBB", "CCC", "DDD"]) {
      expect(reads.filter(path => new URL(path).searchParams.get("base_asset_code") === code)).toHaveLength(2);
    }
  });
}

test("BTC prices show their own stale warning and USD remains independent", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date("2026-11-12T12:00:00Z") });
  const latest = {
    asset: { stellar_asset: "native", symbol: "XLM" }, sync: { stale: false },
    quote: {
      usd: { price: 0.2, last_updated_at: "2026-11-12T12:00:00Z" },
      btc: { price: 0.000002, last_updated_at: "2026-11-12T11:00:00Z" },
    },
  };
  await page.route("**/api/horizon/prices/cex/**", route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("latest")) return route.fulfill({ json: latest });
    const currency = url.searchParams.get("quote") ?? "USD";
    const bar = { timestamp: "2026-11-12T11:00:00Z", unix_ts: 1794481200,
      time_close: "2026-11-12T11:59:59Z", interval: "1h", quote: currency,
      open: 0.1, high: 0.2, low: 0.1, close: 0.2, volume: 1 };
    return route.fulfill({ json: { ...latest, _embedded: { records: [bar] },
      coverage: { from: bar.timestamp, through: bar.time_close, complete: true, interval: "1h", quote: currency } } });
  });
  await page.goto("/analytics?section=prices&price_quote=BTC");
  await expect(page.locator('[data-slot="cex-spot-price"]')).toContainText("0.000002");
  await expect(page.getByText("Stale reference", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "USD", exact: true }).click();
  await expect(page.locator('[data-slot="cex-spot-price"]')).toContainText("$0.20000");
  await expect(page.getByText("Stale reference", { exact: true })).toHaveCount(0);
});

test("cold ledger loading reserves space and keeps the shell stable", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    const shifts: number[] = [];
    Object.assign(window, { auditShifts: shifts });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!(entry as PerformanceEntry & { hadRecentInput: boolean }).hadRecentInput) {
          shifts.push((entry as PerformanceEntry & { value: number }).value);
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/horizon/ledgers/65361580", async route => {
    await gate;
    await route.fallback();
  });
  await page.goto("/ledgers/65361580");
  await expect(page.getByRole("status", { name: "Loading ledger", exact: true })).toBeVisible();
  // Allow an actual painted loading frame before releasing the fixture.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const before = await page.getByRole("switch", { name: "Live updates" }).boundingBox();
  const footer = await page.getByRole("contentinfo", { name: "Site footer" }).boundingBox();
  expect(footer!.y).toBeGreaterThanOrEqual(page.viewportSize()!.height);
  release();
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const after = await page.getByRole("switch", { name: "Live updates" }).boundingBox();
  expect(after!.x).toBeCloseTo(before!.x, 0);
  const cls = await page.evaluate(() => (window as unknown as { auditShifts: number[] }).auditShifts.reduce((sum, n) => sum + n, 0));
  expect(cls).toBeLessThanOrEqual(0.1);
});
