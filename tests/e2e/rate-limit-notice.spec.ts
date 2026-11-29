import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { emptyDirectory, installScopedRowFixtures } from "./scoped-row-fixtures";

const account = "GB3FQB7JYQ37PVYL3DE7ZWYMQCDXZFQBLA23HHJOYA3MIOHCSLT3BCYY";
const accountRecord = {
  id: account, account_id: account, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580,
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: {}, signers: [], data: {}, num_sponsoring: 0, num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "100.0000000", buying_liabilities: "0.0000000", selling_liabilities: "0.0000000" }],
};

function accountOperation(offset: number) {
  const id = String(BigInt("281277472639975420") + BigInt(offset));
  return {
    id, paging_token: id, transaction_hash: "a".repeat(64), type: "payment", type_i: 1,
    transaction_successful: true, source_account: account,
    from: account, to: account, asset_type: "native", amount: "1.0000000",
    created_at: "2026-11-07T23:25:42Z", _links: {},
  };
}

const profile = `/api/horizon/accounts/${account}`;
const operations = profile + "/operations";
const isAccountHead = (url: URL) => url.pathname === operations &&
  url.searchParams.get("limit") === "200" && !url.searchParams.has("cursor");

async function installAccountStreamFixture(page: Page) {
  await page.addInitScript(path => {
    const sources = new Set<(record: unknown) => void>();
    const fetchOther = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.pathname !== path || new Headers(init?.headers).get("accept") !== "text/event-stream")
        return fetchOther(input, init);
      const stream = new ReadableStream({
        start(controller) {
          const publish = (record: unknown) => {
            controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(record) + "\n\n"));
          };
          sources.add(publish);
          init?.signal?.addEventListener("abort", () => {
            sources.delete(publish);
            controller.error(init.signal?.reason);
          }, { once: true });
        },
      });
      return Promise.resolve(new Response(stream, { headers: { "Content-Type": "text/event-stream" } }));
    };
    Object.assign(window, {
      accountStreamCount: () => sources.size,
      announceAccountOperation(record: unknown) {
        for (const publish of sources) publish(record);
      },
    });
  }, operations);
  return {
    streams: () => page.evaluate(() => (window as unknown as { accountStreamCount: () => number }).accountStreamCount()),
    announce: (records: ReturnType<typeof accountOperation>[]) => page.evaluate(records => {
      const stream = window as unknown as { announceAccountOperation: (record: unknown) => void };
      records.forEach(record => stream.announceAccountOperation(record));
    }, records),
  };
}

const snapshotRequest = (url: URL) =>
  url.pathname === "/api/horizon/ledgers" &&
  url.searchParams.get("limit") === "60" &&
  url.searchParams.get("order") === "desc";

test("concurrent rate limits share one dismissible notice and one coordinated retry", async ({ page }, info) => {
  const requests = new Map<string, number>();
  let snapshotRequests = 0;
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await page.route("**/api/horizon/**", route => {
    const url = new URL(route.request().url());
    if (snapshotRequest(url)) snapshotRequests++;
    const path = url.pathname;
    if (path === `/api/horizon/accounts/${account}`)
      return route.fulfill({ json: accountRecord });
    requests.set(path, (requests.get(path) ?? 0) + 1);
    return route.fulfill({ status: 429, headers: { "retry-after": "2" }, json: { title: "Too many requests" } });
  });
  await page.goto(`/accounts/${account}?activity_chart=bars&activity_range=30`);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.getByText("Data unavailable", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Activity unavailable", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Value unavailable", { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /^Retry in/ })).toBeDisabled();
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({ path: `docs/screenshots/rate-limit-modal-${info.project.name}.png` });

  await dialog.getByRole("button", { name: "Keep browsing" }).click();
  await expect(dialog).not.toBeVisible();
  const notice = page.locator('[data-slot="rate-limit-notice"]');
  await expect(notice).toHaveCount(1);
  await expect(page.getByRole("heading", { name: `Account ${account}`, exact: true })).toBeVisible();
  const payments = page.getByRole("tab", { name: "Payments", exact: true });
  if (await payments.count()) await payments.click();
  else {
    await page.getByRole("button", { name: "More account sections" }).click();
    await page.getByRole("menuitem", { name: "Payments", exact: true }).click();
  }
  await expect.poll(() => requests.get(`/api/horizon/accounts/${account}/payments`) ?? 0).toBeGreaterThan(0);
  await expect(dialog).not.toBeVisible();
  await notice.getByRole("button", { name: "View notice" }).click();
  await expect(dialog).toBeVisible();
  const inactivePaths = ["activity", "value-history", "operations"].map(resource => `/api/horizon/accounts/${account}/${resource}`);
  const readCounts = () => inactivePaths.map(path => requests.get(path) ?? 0);
  const before = readCounts();
  const paymentsPath = `/api/horizon/accounts/${account}/payments`;
  const beforePayments = requests.get(paymentsPath) ?? 0;
  await expect(dialog.getByRole("button", { name: "Try again", exact: true })).toBeEnabled();
  expect(snapshotRequests).toBe(1);
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => snapshotRequests).toBe(2);
  await expect.poll(() => requests.get(paymentsPath) ?? 0).toBeGreaterThan(beforePayments);
  // Inactive Activity readers remain stopped while Payments owns the workspace.
  expect(readCounts()).toEqual(before);
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Keep browsing" }).click();
  await page.getByRole("tab", { name: "Activity", exact: true }).click();
  for (const [index, path] of inactivePaths.entries())
    await expect.poll(() => requests.get(path) ?? 0).toBeGreaterThan(before[index]);
  expect(errors).toEqual([]);
});

test("a limited live account history keeps its rows and retries the failed head", async ({ page }) => {
  await installScopedRowFixtures(page);
  const { streams, announce } = await installAccountStreamFixture(page);
  await page.clock.install();
  let accountReads = 0;
  let summaryReads = 0;
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === profile) accountReads++;
    if (path === profile + "/activity") summaryReads++;
  });
  await page.route(`**/api/horizon/accounts/${account}`, route => route.fulfill({ json: accountRecord }));
  const rows = Array.from({ length: 30 }, (_, index) => accountOperation(-index));
  const newest = accountOperation(1);
  const isOperationsPage = (url: URL) => url.pathname === operations && url.searchParams.get("limit") === "200";
  let limited = false;
  let recovered = false;
  await page.route(isOperationsPage, route => {
    if (new URL(route.request().url()).searchParams.has("cursor"))
      return route.fulfill({ json: { _embedded: { records: [] }, has_more: false } });
    return limited
      ? route.fulfill({ status: 429, headers: { "Retry-After": "3" }, json: { title: "Too many requests" } })
      : route.fulfill({ json: { _embedded: { records: recovered ? [newest, ...rows] : rows }, has_more: true } });
  });
  await page.goto(`/accounts/${account}?activity_range=30`);
  const operationsRegion = page.getByRole("region", { name: "Recent activity", exact: true, includeHidden: true });
  const displayed = operationsRegion.locator('[data-slot="operation-activity-row"]');
  await expect(displayed).toHaveCount(20);
  await expect.poll(streams).toBe(1);
  await expect.poll(() => Math.min(accountReads, summaryReads)).toBeGreaterThan(0);
  const before = [accountReads, summaryReads];

  limited = true;
  await announce([newest]);
  await page.clock.runFor(2600);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  await expect(displayed).toHaveCount(20);
  await expect.poll(streams, { timeout: 2000 }).toBe(0);
  await Promise.all([
    expect(page.waitForRequest(request => isOperationsPage(new URL(request.url())), { timeout: 1600 })).rejects.toThrow("Timeout"),
    page.clock.runFor(2500),
  ]);
  expect([accountReads, summaryReads]).toEqual(before);

  limited = false;
  recovered = true;
  await page.clock.fastForward(4000);
  const reloaded = page.waitForRequest(request => isOperationsPage(new URL(request.url())));
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  expect(new URL((await reloaded).url()).searchParams.has("cursor")).toBe(false);
  await expect(displayed).toHaveCount(20);
  await expect(displayed.first()).toHaveAttribute("data-operation-id", newest.id);
  await expect.poll(() => [accountReads, summaryReads]).toEqual(before.map(count => count + 1));
  await expect.poll(streams).toBe(1);
});

test("Activity retains announced rows through a cached head and a partial replay", async ({ page }) => {
  await installScopedRowFixtures(page);
  const { streams, announce } = await installAccountStreamFixture(page);
  await page.clock.install();
  await page.route("**" + profile, route => route.fulfill({ json: accountRecord }));
  let accountReads = 0;
  let summaryReads = 0;
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === profile) accountReads++;
    if (path === profile + "/activity") summaryReads++;
  });
  const rows = Array.from({ length: 20 }, (_, index) => accountOperation(-index));
  const [first, second, whileReading] = [accountOperation(1), accountOperation(2), accountOperation(3)];
  let headReads = 0;
  let releaseReplay!: () => void;
  const replayCanSettle = new Promise<void>(resolve => { releaseReplay = resolve; });
  await page.route(isAccountHead, async route => {
    const read = ++headReads;
    if (read === 3) await replayCanSettle;
    const records = read <= 2 ? rows : read === 3 ? [first, rows[0]] :
      read === 4 ? [second, first] : [whileReading, second, first, ...rows];
    await route.fulfill({ json: { _embedded: { records }, has_more: false } });
  });
  try {
    await page.goto(`/accounts/${account}?activity_range=30`);
    const displayed = page.getByRole("region", { name: "Recent activity", exact: true }).locator('[data-slot="operation-activity-row"]');
    await expect(displayed).toHaveCount(20);
    await expect.poll(streams).toBe(1);
    await expect.poll(() => Math.min(accountReads, summaryReads)).toBeGreaterThan(0);
    const before = [accountReads, summaryReads];
    const unchanged = page.waitForResponse(response => isAccountHead(new URL(response.url())));
    await announce([first, second]);
    await page.clock.runFor(2600);
    await unchanged;
    await expect(displayed.first()).toHaveAttribute("data-operation-id", rows[0].id);
    await page.clock.runFor(800);
    expect(headReads).toBe(2);
    expect.soft([accountReads, summaryReads]).toEqual(before);

    await page.clock.runFor(4000);
    await expect.poll(() => headReads, { timeout: 2500 }).toBe(3);
    await announce([whileReading]);
    releaseReplay();
    await expect(displayed.first()).toHaveAttribute("data-operation-id", first.id);
    await expect(displayed).toHaveCount(20);
    await expect.poll(() => [accountReads, summaryReads]).toEqual(before.map(count => count + 1));

    await page.clock.runFor(4500);
    await expect(displayed.first()).toHaveAttribute("data-operation-id", second.id);
    await expect(displayed).toHaveCount(20);
    await expect.poll(() => [accountReads, summaryReads]).toEqual(before.map(count => count + 2));

    await page.clock.runFor(4500);
    await expect(displayed.first()).toHaveAttribute("data-operation-id", whileReading.id);
    await expect(displayed.nth(1)).toHaveAttribute("data-operation-id", second.id);
    await expect.poll(() => [accountReads, summaryReads]).toEqual(before.map(count => count + 3));
    await page.clock.fastForward(5000);
    expect(headReads).toBe(5);
  } finally {
    releaseReplay();
  }
});

test("Activity bounds unchanged head replays and waits while paused or hidden", async ({ page }) => {
  await installScopedRowFixtures(page);
  const { streams, announce } = await installAccountStreamFixture(page);
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", { get: () => hidden });
    Object.assign(window, {
      activityVisibility(value: boolean) {
        hidden = value;
        document.dispatchEvent(new Event("visibilitychange"));
      },
    });
  });
  const visibility = (hidden: boolean) => page.evaluate(hidden => {
    (window as unknown as { activityVisibility: (hidden: boolean) => void }).activityVisibility(hidden);
  }, hidden);
  await page.clock.install();
  await page.route("**" + profile, route => route.fulfill({ json: accountRecord }));
  let headReads = 0;
  const rows = Array.from({ length: 20 }, (_, index) => accountOperation(-index));
  const staged = accountOperation(1);
  const newer = accountOperation(2);
  await page.route(isAccountHead, route => {
    headReads++;
    const records = headReads === 2 ? [] : headReads === 3 ? rows.slice(1, 3) :
      headReads === 4 ? [newer, rows[1]] : headReads >= 5 ? [newer, staged, ...rows] : rows;
    return route.fulfill({ json: { _embedded: { records }, has_more: false } });
  });
  await page.goto(`/accounts/${account}?activity_range=30`);
  const displayed = page.getByRole("region", { name: "Recent activity", exact: true }).locator('[data-slot="operation-activity-row"]');
  await expect(displayed).toHaveCount(20);
  await expect.poll(streams).toBe(1);
  const unchanged = page.waitForResponse(response => isAccountHead(new URL(response.url())));
  await announce([staged]);
  await page.clock.runFor(2600);
  await (await unchanged).finished();
  await page.clock.runFor(500);
  await expect(displayed).toHaveCount(20);
  await expect(displayed.first()).toHaveAttribute("data-operation-id", rows[0].id);
  const live = page.getByRole("switch", { name: "Live updates", exact: true });
  await live.click();
  await expect.poll(streams).toBe(0);
  await page.clock.fastForward(5000);
  expect(headReads).toBe(2);
  await visibility(true);
  await live.click();
  await expect(live).toBeChecked();
  await page.clock.fastForward(5000);
  expect(await streams()).toBe(0);
  expect(headReads).toBe(2);
  await visibility(false);
  await expect.poll(streams).toBe(1);
  await page.clock.runFor(5000);
  await expect.poll(() => headReads, { timeout: 2500 }).toBe(3);
  await expect(displayed.first()).toHaveAttribute("data-operation-id", rows[0].id);
  await expect(displayed).toHaveCount(20);
  await page.clock.runFor(6000);
  expect(headReads).toBe(3);
  await announce([staged]);
  await page.clock.runFor(2700);
  expect(headReads).toBe(3);
  const contradictory = page.waitForResponse(response => isAccountHead(new URL(response.url())));
  await announce([newer]);
  await page.clock.runFor(2700);
  await (await contradictory).finished();
  await page.clock.runFor(500);
  await expect(displayed.first()).toHaveAttribute("data-operation-id", rows[0].id);
  await expect(displayed).toHaveCount(20);
  await page.clock.runFor(4500);
  await expect(displayed.first()).toHaveAttribute("data-operation-id", newer.id);
  await expect(displayed.nth(1)).toHaveAttribute("data-operation-id", staged.id);
  expect(headReads).toBe(5);
});

test("a large Activity burst still acknowledges the latest bounded head", async ({ page }) => {
  await installScopedRowFixtures(page);
  const { streams, announce } = await installAccountStreamFixture(page);
  await page.clock.install();
  await page.route("**" + profile, route => route.fulfill({ json: accountRecord }));
  let summaryReads = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === profile + "/activity") summaryReads++;
  });
  const initial = Array.from({ length: 20 }, (_, index) => accountOperation(-index));
  const burst = Array.from({ length: 450 }, (_, index) => accountOperation(index + 1));
  const latest = burst.slice(-200).reverse();
  let announced = false;
  await page.route(isAccountHead, route =>
    route.fulfill({ json: { _embedded: { records: announced ? latest : initial }, has_more: false } }));
  await page.goto(`/accounts/${account}?activity_range=30`);
  await expect.poll(streams).toBe(1);
  await expect.poll(() => summaryReads).toBeGreaterThan(0);
  const before = summaryReads;
  announced = true;
  await announce([...burst, burst[0], burst.at(-1)!]);
  await page.clock.runFor(2700);
  const top = page.getByRole("region", { name: "Recent activity", exact: true }).locator('[data-slot="operation-activity-row"]').first();
  await expect(top).toHaveAttribute("data-operation-id", latest[0].id);
  await expect.poll(() => summaryReads, { timeout: 2000 }).toBe(before + 1);
});

test("Activity waits for a full forward head when a short head has no overlap", async ({ page }) => {
  await installScopedRowFixtures(page);
  const { streams, announce } = await installAccountStreamFixture(page);
  await page.clock.install();
  await page.route("**" + profile, route => route.fulfill({ json: accountRecord }));
  let summaryReads = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === profile + "/activity") summaryReads++;
  });
  const initial = Array.from({ length: 20 }, (_, index) => accountOperation(-index));
  const next = Array.from({ length: 200 }, (_, index) => accountOperation(400 - index));
  let headReads = 0;
  await page.route(isAccountHead, route => {
    headReads++;
    const records = headReads === 1 ? initial : headReads === 2 ? next.slice(0, 1) : next;
    return route.fulfill({ json: { _embedded: { records }, has_more: false } });
  });
  await page.goto(`/accounts/${account}?activity_range=30`);
  const displayed = page.getByRole("region", { name: "Recent activity", exact: true }).locator('[data-slot="operation-activity-row"]');
  await expect(displayed).toHaveCount(20);
  await expect.poll(streams).toBe(1);
  await expect.poll(() => summaryReads).toBeGreaterThan(0);
  const before = summaryReads;

  const shortHead = page.waitForResponse(response => isAccountHead(new URL(response.url())));
  await announce([next[0]]);
  await page.clock.runFor(2600);
  await (await shortHead).finished();
  await page.clock.runFor(500);
  await expect(displayed).toHaveCount(20, { timeout: 2000 });
  await expect(displayed.first()).toHaveAttribute("data-operation-id", initial[0].id);
  expect(summaryReads).toBe(before);

  await page.clock.runFor(4500);
  await expect(displayed.first()).toHaveAttribute("data-operation-id", next[0].id);
  await expect(displayed).toHaveCount(20);
  await expect.poll(() => summaryReads).toBe(before + 1);
  expect(headReads).toBe(3);
});

test("coordinated Activity retry resumes the failed continuation without losing visible rows", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install();
  const profile = `/api/horizon/accounts/${account}`;
  await page.route("**" + profile, route => route.fulfill({ json: accountRecord }));
  const rows = Array.from({ length: 20 }, (_, index) => accountOperation(-index));
  const older = accountOperation(-20);
  const cursor = rows.at(-1)!.paging_token;
  const reads: (string | null)[] = [];
  let limited = true;
  await page.route(url => url.pathname === profile + "/operations" && url.searchParams.get("limit") === "200", route => {
    const requestedCursor = new URL(route.request().url()).searchParams.get("cursor");
    reads.push(requestedCursor);
    if (!requestedCursor) return route.fulfill({ json: { _embedded: { records: rows }, has_more: true } });
    if (limited) return route.fulfill({ status: 429, headers: { "Retry-After": "2" }, json: { title: "Too many requests" } });
    return route.fulfill({ json: { _embedded: { records: [older] }, has_more: false } });
  });
  await page.goto(`/accounts/${account}?activity_range=30&op_day=2026-11-07`);
  const activity = page.getByRole("region", { name: "Recent activity", exact: true, includeHidden: true });
  const displayed = activity.locator('[data-slot="operation-activity-row"]');
  await expect(displayed).toHaveCount(20);
  await displayed.last().scrollIntoViewIfNeeded();
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  expect(reads).toEqual([null, cursor]);
  await expect(displayed).toHaveCount(20);

  limited = false;
  await page.clock.fastForward(3000);
  await dialog.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(displayed).toHaveCount(21);
  await expect(displayed.last()).toHaveAttribute("data-operation-id", older.id);
  expect(reads).toEqual([null, cursor, cursor]);
});

test("SDK-only rate limits use the relay cooldown without a duplicate inline warning", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route(snapshotRequest, (route) => route.fulfill({
    status: 429,
    headers: { "Retry-After": "17" },
    json: { detail: "The response cache is cooling down." },
  }));
  await page.goto("/network");
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Retry in 1[4-8]s$/ })).toBeDisabled();
  await expect(page.getByText("Connection unavailable", { exact: true })).toHaveCount(0);
  await Promise.all([
    expect(page.waitForRequest((request) => snapshotRequest(new URL(request.url())), { timeout: 1000 }))
      .rejects.toThrow("Timeout"),
    page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    }),
  ]);
});

test("an unavailable optional SDK fee sample leaves successful network records visible", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.route((url) => url.pathname === "/api/horizon/fee_stats", (route) => route.fulfill({
    status: 429,
    headers: { "Retry-After": "17" },
    json: { detail: "The optional fee sample is cooling down." },
  }));
  await page.goto("/");
  const ledgers = page.getByRole("region", { name: "Latest ledgers", exact: true });
  await expect(ledgers.getByRole("link", { name: /^Open ledger / }).first()).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Updates temporarily paused" })).toHaveCount(0);
});

test("unrelated request failures remain inline", async ({ page }) => {
  await page.route("**/api/horizon/**", route => route.fulfill({ status: 503, json: { title: "Service unavailable" } }));
  await page.goto(`/accounts/${account}`);
  await expect(page.getByText("Data unavailable", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Updates temporarily paused" })).toHaveCount(0);
});
