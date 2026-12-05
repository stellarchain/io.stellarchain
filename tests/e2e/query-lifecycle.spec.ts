import { expect, test, type Page } from "@playwright/test";
import { installScopedRowFixtures, scopedRowIds } from "./scoped-row-fixtures";

async function simulateVisibility(page: Page) {
  // Headless Chrome keeps tabs visible; dispatch the actual browser lifecycle
  // event against deterministic responses instead of waiting for a real tab switch.
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
    Object.assign(window, {
      queryVisibility(value: boolean) {
        hidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      },
    });
  });
}

const visibility = (page: Page, hidden: boolean) => page.evaluate(value => {
  (window as unknown as { queryVisibility: (hidden: boolean) => void }).queryVisibility(value);
}, hidden);

test("queries preserve their snapshot while paused or hidden and resume once", async ({ page }) => {
  await installScopedRowFixtures(page);
  await simulateVisibility(page);
  await page.clock.install();
  let reads = 0;
  await page.route("**/api/orion/claimable_balances?**", route => {
    reads++;
    const records = Array.from({ length: reads }, (_, index) => {
      const id = "00000000" + (reads - index).toString(16).padStart(64, "0");
      return {
        id, paging_token: `65361580-${id}`, asset: "native", amount: "1.0000001",
        sponsor: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
        last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
        claimants: [{ destination: "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4", predicate: { unconditional: true } }],
      };
    });
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.goto("/claimable-balances?view=overview");
  const metrics = page.getByLabel("Claimable balance metrics", { exact: true });
  await expect(metrics).toBeVisible();
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);
  const count = metrics.locator('[data-slot="card"]').filter({ hasText: "Sampled balances" }).locator('[data-slot="card-content"] > p').first();
  await expect(count).toHaveText("1");
  expect(reads).toBe(1);
  const snapshot = await metrics.textContent();

  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await page.clock.runFor(50);
  expect(reads).toBe(1); // Pausing must not initiate an extra fresh read.
  await page.clock.fastForward(60_001);
  expect(reads).toBe(1);
  // Read the same way the snapshot was: rolling digits sit in shadow roots, which `toHaveText` pierces and `textContent` does not.
  await expect.poll(() => metrics.textContent()).toBe(snapshot);
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);

  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await expect.poll(() => reads).toBe(2);
  await expect(count).toHaveText("2");
  await page.clock.fastForward(30_001);
  await expect.poll(() => reads).toBe(3);
  await expect(count).toHaveText("3");
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);

  await visibility(page, true);
  const hiddenReads = reads, hiddenSnapshot = await metrics.textContent();
  await page.clock.fastForward(60_001);
  expect(reads).toBe(hiddenReads);
  await expect.poll(() => metrics.textContent()).toBe(hiddenSnapshot);
  await visibility(page, false);
  await expect.poll(() => reads).toBe(hiddenReads + 1);
  await expect(count).toHaveText("4");
});

test("offline queries keep their snapshot and recover once when the browser reconnects", async ({ page }) => {
  await installScopedRowFixtures(page);
  await simulateVisibility(page);
  await page.addInitScript(() => {
    let online = true;
    Object.defineProperty(navigator, "onLine", { get: () => online });
    Object.assign(window, {
      queryOnline(value: boolean) {
        online = value;
        window.dispatchEvent(new Event(online ? "online" : "offline"));
      },
    });
  });
  const setOnline = (online: boolean) => page.evaluate(value => {
    (window as unknown as { queryOnline: (online: boolean) => void }).queryOnline(value);
  }, online);
  await page.clock.install();
  const isSample = (url: URL) => url.pathname === "/api/orion/claimable_balances" && url.searchParams.get("limit") === "200";
  let reads = 0;
  await page.route(isSample, route => {
    reads++;
    return route.fulfill({ json: { _embedded: { records: [] }, _links: {} } });
  });
  await page.goto("/claimable-balances?view=overview");
  const metrics = page.getByLabel("Claimable balance metrics", { exact: true });
  await expect(metrics).toBeVisible();
  await expect.poll(() => reads).toBe(1);
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);

  await setOnline(false);
  await page.clock.fastForward(61_000);
  await visibility(page, true);
  await visibility(page, false);
  await page.clock.runFor(100);
  expect(reads).toBe(1);
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);

  await setOnline(true);
  await expect.poll(() => reads).toBe(2);
  await setOnline(true);
  await page.clock.runFor(100);
  expect(reads).toBe(2);
});

test("paused queries allow explicit failure recovery and initial reads in a new workspace", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  let failed = true, reads = 0, recordReads = 0;
  await page.route("**/api/orion/claimable_balances?**", route => {
    if (new URL(route.request().url()).searchParams.get("limit") === "100") recordReads++;
    else reads++;
    return failed
      ? route.fulfill({ status: 503, json: { title: "Unavailable fixture" } })
      : route.fulfill({ json: { _embedded: { records: [] }, _links: {} } });
  });
  await page.goto("/claimable-balances?view=overview");
  await expect(page.getByText("Data unavailable", { exact: true })).toBeVisible();
  const initialReads = reads;
  await page.getByRole("switch", { name: "Live updates", exact: true }).click();
  await page.clock.runFor(50);
  expect(reads).toBe(initialReads);
  failed = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => reads).toBe(initialReads + 1);
  await expect(page.getByText("Data unavailable", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Live updates", exact: true })).not.toBeChecked();

  await page.getByRole("tab", { name: "Records", exact: true }).click();
  await expect.poll(() => recordReads).toBe(1);
  await expect(page.getByText("No claimable balances yet", { exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Live updates", exact: true })).not.toBeChecked();
  const currentReads = recordReads;
  await page.clock.fastForward(60_001);
  expect(recordReads).toBe(currentReads);
});

test("a rate-limited query waits for coordinated retry across passive refreshes", async ({ page }) => {
  await installScopedRowFixtures(page);
  await simulateVisibility(page);
  await page.clock.install();
  const isSample = (url: URL) => url.pathname === "/api/orion/claimable_balances" && url.searchParams.get("limit") === "200";
  let limited = true, reads = 0;
  await page.route(isSample, (route) => {
    reads++;
    return limited
      ? route.fulfill({ status: 429, headers: { "Retry-After": "7" }, json: { detail: "Sample request is limited" } })
      : route.fulfill({ json: { _embedded: { records: [] }, _links: {} } });
  });
  await page.goto("/claimable-balances?view=overview");
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  expect(reads).toBe(1);
  await dialog.getByRole("button", { name: "Keep browsing", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const toggle = page.getByRole("switch", { name: "Live updates", exact: true });
  await Promise.all([
    expect(page.waitForRequest(request => isSample(new URL(request.url())), { timeout: 2000 })).rejects.toThrow("Timeout"),
    (async () => {
      await visibility(page, true);
      await visibility(page, false);
      await toggle.click();
      await expect(toggle).not.toBeChecked();
      await toggle.click();
      await expect(toggle).toBeChecked();
      await page.clock.fastForward(31_000);
    })(),
  ]);
  expect(reads).toBe(1);

  limited = false;
  const notice = page.locator('[data-slot="rate-limit-notice"]');
  await notice.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => reads).toBe(2);
  const metrics = page.getByLabel("Claimable balance metrics", { exact: true });
  await expect(metrics).toBeVisible();
  await expect(metrics.locator('[data-slot="skeleton"]')).toHaveCount(0);
  await page.clock.fastForward(30_001);
  await expect.poll(() => reads).toBe(3);
});

test("a limited record head closes its scoped stream until retry succeeds", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    let active = 0;
    Object.assign(window, {
      activeQueryStreams: () => active,
      EventSource: class {
        constructor() { active++; }
        close() { active--; }
      },
    });
  });
  await page.clock.install();
  const path = `/contracts/${scopedRowIds.contract}/transactions`;
  let limited = true;
  await page.route(url => url.pathname === `/api/orion${path}`, (route) => limited
    ? route.fulfill({ status: 429, headers: { "Retry-After": "7" }, json: { detail: "Record head is limited" } })
    : route.fallback());
  const streams = () => page.evaluate(() => (window as unknown as { activeQueryStreams: () => number }).activeQueryStreams());
  await page.goto(path);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  await expect.poll(streams).toBe(0);

  limited = false;
  await page.clock.fastForward(8_000);
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await expect.poll(streams).toBe(1);
});

test("record stream cadence changes do not issue duplicate head reads", async ({ page }) => {
  await installScopedRowFixtures(page);
  await simulateVisibility(page);
  const path = `/contracts/${scopedRowIds.contract}/transactions`;
  await page.addInitScript(({ path, id }) => {
    const sources = new Set<FixtureSource>();
    class FixtureSource {
      onmessage?: (event: { data: string }) => void;
      onerror?: () => void;
      constructor(url: string) {
        if (new URL(url, location.href).pathname === path) sources.add(this);
      }
      close() { sources.delete(this); }
    }
    Object.assign(window, {
      EventSource: FixtureSource,
      scopedQueryStreams: () => sources.size,
      recordStreamBurst() {
        for (const source of sources) {
          for (const record of [{ id }, { id, paging_token: "9007199254740993" }, { id }])
            source.onmessage?.({ data: JSON.stringify(record) });
        }
      },
      recordStreamInterrupted() {
        for (const source of sources) source.onerror?.();
      },
      recordStreamGreeting() {
        for (const source of sources) source.onmessage?.({ data: '"hello"' });
      },
      recordStreamControls() {
        for (const source of sources) {
          for (const data of ["not JSON", '"heartbeat"', "null", "[]", '{"type":"control"}', '{"code":429}', '{"id":" "}', '{"id":42}'])
            source.onmessage?.({ data });
        }
      },
    });
  }, { path: "/api/orion" + path, id: scopedRowIds.transaction });
  await page.clock.install();
  const isHead = (url: URL) => url.pathname === "/api/orion" + path && !url.searchParams.has("cursor");
  let reads = 0;
  await page.route(isHead, route => {
    reads++;
    return route.fallback();
  });
  const streams = () => page.evaluate(() => (window as unknown as { scopedQueryStreams: () => number }).scopedQueryStreams());
  const burst = () => page.evaluate(() => (window as unknown as { recordStreamBurst: () => void }).recordStreamBurst());
  const interrupt = () => page.evaluate(() => (window as unknown as { recordStreamInterrupted: () => void }).recordStreamInterrupted());
  const greet = () => page.evaluate(() => (window as unknown as { recordStreamGreeting: () => void }).recordStreamGreeting());
  const controls = () => page.evaluate(() => (window as unknown as { recordStreamControls: () => void }).recordStreamControls());
  await page.goto(path);
  await expect(page.locator('[data-slot="transaction-activity-row"]').first()).toBeVisible();
  await expect.poll(streams).toBe(1);
  expect(reads).toBe(1);

  await burst();
  await page.clock.runFor(500);
  expect.soft(reads).toBe(1);
  await page.clock.runFor(1500);
  await expect.poll(() => reads).toBe(2);
  await page.clock.fastForward(12_000);
  expect(reads).toBe(2); // The connected stream uses the slower fallback.

  await interrupt();
  await greet();
  await controls();
  await page.clock.runFor(2000);
  expect(reads).toBe(2); // A control frame does not trigger a head read or slow fallback polling.
  await page.clock.fastForward(10_000);
  await expect.poll(() => reads).toBe(3);
  await expect.poll(streams).toBe(1);

  const recovery = page.waitForResponse(response => isHead(new URL(response.url())));
  await burst();
  await page.clock.runFor(500);
  expect(reads).toBe(3);
  await page.clock.runFor(1500);
  await (await recovery).finished();
  await expect.poll(() => reads).toBe(4);
  await page.clock.runFor(500);
  await page.clock.fastForward(12_000);
  await page.clock.runFor(500);
  expect(reads).toBe(4); // Only a real record restores the slower fallback.

  await visibility(page, true);
  await expect.poll(streams).toBe(0);
  await visibility(page, false);
  await expect.poll(streams).toBe(1);
  await greet();
  await controls();
  await interrupt();
  await expect.poll(streams).toBe(0); // A stream without a record returns to polling on error.
});

test("a retained live continuation keeps its focused manual paging control", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    Object.assign(window, { EventSource: class { close() {} } });
  });
  await page.clock.install();
  const path = `/contracts/${scopedRowIds.contract}/transactions`;
  const isTransactionPage = (url: URL) => url.pathname === "/api/orion" + path;
  let heads = 0;
  let replaceHead = false;
  const olderCursors: string[] = [];
  const ledger = scopedRowIds.ledger + 1;
  const rebasedRows = Array.from({ length: 60 }, (_, index) => {
    const hash = index.toString(16).padStart(8, "0") + "b".repeat(56);
    return {
      id: hash, hash, paging_token: String((BigInt(ledger) << BigInt(32)) + BigInt(60 - index) * BigInt(4096)),
      ledger, successful: true, source_account: scopedRowIds.account, fee_charged: "100",
      operation_count: 1, created_at: "2026-11-07T23:26:00Z", _links: {},
    };
  });
  await page.route(isTransactionPage, route => {
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get("cursor");
    if (cursor) olderCursors.push(cursor);
    else heads++;
    if (replaceHead) {
      const start = cursor ? rebasedRows.findIndex(row => row.paging_token === cursor) + 1 : 0;
      const records = rebasedRows.slice(start, start + (cursor ? 1 : 50));
      return route.fulfill({ json: { _embedded: { records }, has_more: start + records.length < rebasedRows.length } });
    }
    // Use the ordinary ordered fixtures in short pages to reach the empty-page limit.
    url.searchParams.set("limit", "1");
    return route.fallback({ url: url.toString() });
  });
  await page.goto(path + "?tx_query=nomatch999");
  await page.locator('[data-slot="infinite-scroll"]').scrollIntoViewIfNeeded();
  const older = page.getByRole("button", { name: "Keep searching older transactions", exact: true });
  await older.focus();
  await expect(older).toBeFocused();
  expect(heads).toBe(1);
  expect(olderCursors).toHaveLength(5);
  const before = [...olderCursors];

  const refreshed = page.waitForResponse(response => {
    const url = new URL(response.url());
    return isTransactionPage(url) && !url.searchParams.has("cursor");
  });
  await page.clock.fastForward(10_050);
  await (await refreshed).finished();
  await page.clock.runFor(500);
  expect(heads).toBe(2);
  await expect.soft(older).toBeFocused({ timeout: 1000 });
  expect(olderCursors).toEqual(before);

  await page.keyboard.press("Enter");
  await expect.poll(() => olderCursors.length).toBe(before.length + 5);
  await expect(older).toBeVisible();

  replaceHead = true;
  await page.clock.fastForward(10_050);
  await expect.poll(() => heads).toBe(3);
  await expect.poll(() => olderCursors.slice(before.length + 5))
    .toEqual(rebasedRows.slice(49, 54).map(row => row.paging_token));
  await expect(older).toBeVisible();
});

test("fresh continuation pages reach the manual paging limit after head retry", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.addInitScript(() => {
    Object.assign(window, { EventSource: class { close() {} } });
  });
  await page.clock.install();
  const path = `/contracts/${scopedRowIds.contract}/transactions`;
  let heads = 0;
  let failHead = false;
  const cursors: string[] = [];
  await page.route(url => url.pathname === "/api/orion" + path, route => {
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get("cursor");
    if (cursor) cursors.push(cursor);
    else {
      heads++;
      if (failHead) return route.fulfill({ status: 503, json: { detail: "Temporary transaction outage" } });
    }
    url.searchParams.set("limit", "1");
    return route.fallback({ url: url.toString() });
  });

  await page.goto(path + "?tx_query=nomatch999");
  const footer = page.locator('[data-slot="infinite-scroll"]');
  const older = page.getByRole("button", { name: "Keep searching older transactions", exact: true });
  await footer.scrollIntoViewIfNeeded();
  await expect(older).toBeVisible();
  expect(heads).toBe(1);
  expect(cursors).toHaveLength(5);
  const initialCursors = [...cursors];

  failHead = true;
  await page.clock.fastForward(10_050);
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  await expect(retry).toBeVisible();
  expect(heads).toBe(2);
  failHead = false;
  await retry.click();
  await expect.poll(() => heads).toBe(3);
  await footer.scrollIntoViewIfNeeded();
  await page.clock.runFor(1250);
  await expect(older).toBeVisible({ timeout: 4000 });
  const retriedCursors = [...initialCursors, ...initialCursors];
  expect(cursors).toEqual(retriedCursors);

  await older.focus();
  await expect(older).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => cursors.length).toBe(15);
  await expect(older).toBeVisible();
  const resumedCursors = cursors.slice(retriedCursors.length);
  expect(new Set(resumedCursors).size).toBe(5);
  expect(resumedCursors.some(cursor => initialCursors.includes(cursor))).toBe(false);
});

test("an incomplete market-history window repairs once after the hidden tab returns", async ({ page }) => {
  await installScopedRowFixtures(page);
  await simulateVisibility(page);
  await page.clock.install({ time: new Date("2026-11-15T12:00:00Z") });
  let reads = 0;
  await page.route(url => url.pathname === "/api/orion/trade_aggregations", (route) => {
    reads++;
    return route.fulfill({ json: { _embedded: { records: [] }, coverage: { complete: false } } });
  });
  await page.goto(`/markets/XLM/${encodeURIComponent(`USDC:${scopedRowIds.account}`)}`);
  const chart = page.getByRole("region", { name: "Market price history", exact: true });
  await expect(chart).toContainText("Partial daily history.");
  expect(reads).toBe(1);

  await visibility(page, true);
  await page.clock.fastForward(16_000);
  expect(reads).toBe(1);
  await visibility(page, false);
  await expect.poll(() => reads).toBe(2);
  await expect(chart).toContainText("Partial daily history.");
  await page.clock.fastForward(16_000);
  expect(reads).toBe(2);
});
