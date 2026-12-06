import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { LiveBatch } from "../../src/lib/stellar-live";
import { emptyDirectory } from "./scoped-row-fixtures";

const ledger = (sequence: number) => ({
  id: String(sequence), paging_token: String(sequence), sequence,
  hash: sequence.toString(16).padStart(64, "0"), closed_at: "2026-11-14T12:00:20Z",
  successful_transaction_count: 12, failed_transaction_count: 0, operation_count: 14,
  max_tx_set_size: 1000, base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
  protocol_version: 29, _links: {},
});

const head = ledger(65361580);
const tail = ledger(65361578);
const latest = ledger(65361581);
const transaction = (suffix: string, paging_token: string) => ({
  id: suffix.padStart(64, "0"), hash: suffix.padStart(64, "0"), paging_token,
  ledger: head.sequence, successful: true,
  source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
  fee_charged: "100", operation_count: 1, created_at: head.closed_at, _links: {},
});
const restTransaction = transaction("1", "9007199254740993");
const liveTransaction = transaction("2", "9007199254740994");

async function installLiveWorker(page: Page) {
  await page.addInitScript(() => {
    let subscriptions = 0;
    class FixtureWorker {
      port = {
        onmessage: null as null | ((event: MessageEvent) => void),
        start() {},
        close() {},
        postMessage: (message: { type: string; ledgersCursor: string; transactionsCursor: string }) => {
          if (message.type !== "subscribe") return;
          window.addEventListener("fixture-live-batch", event => {
            if (event instanceof CustomEvent) this.port.onmessage?.(new MessageEvent("message", { data: event.detail }));
          });
          queueMicrotask(() => this.port.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
          const { dataset } = document.documentElement;
          dataset.workerSubscriptions = String(++subscriptions);
          dataset.workerLedgerCursor = message.ledgersCursor;
          dataset.workerTransactionCursor = message.transactionsCursor;
        },
      };
    }
    Object.assign(window, { SharedWorker: FixtureWorker });
  });
}

async function openLiveOverview(page: Page, snapshot = () => [head, tail]) {
  await page.route("**/api/orion/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const records = pathname === "/api/orion/ledgers" ? snapshot() : pathname === "/api/orion/transactions" ? [restTransaction] : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await installLiveWorker(page);
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-worker-subscriptions", "1");
  const rows = page.getByRole("region", { name: "Latest ledgers", exact: true }).locator('[data-slot="ledger-activity-row"]');
  await expect(rows).toHaveCount(2);
  return { root, rows };
}

type LiveRecord = { id: string; paging_token: string };
type BatchStatus = Partial<Pick<LiveBatch, "ledgerState" | "transactionState" | "lastLedgerAt">>;
const publish = (page: Page, ledgers: LiveRecord[], transactions: LiveRecord[] = [], status: BatchStatus = {}) => page.evaluate(data => {
  window.dispatchEvent(new CustomEvent("fixture-live-batch", { detail: {
    type: "batch", ledgers: data.ledgers, transactions: data.transactions,
    lastLedgerAt: Date.now(), ledgerState: "live", transactionState: "live", received: data.ledgers.length, ...data.status,
  } }));
}, { ledgers, transactions, status });

const reconnectNotice = (page: Page) => page.getByRole("alert").filter({ hasText: "Reconnecting to mainnet" });

test("a routine transaction-stream retry does not interrupt a fresh ledger feed", async ({ page }) => {
  await page.clock.install();
  const { rows } = await openLiveOverview(page);
  await publish(page, [latest], [], { transactionState: "reconnecting" });
  await page.clock.runFor(1100);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);
  await expect(reconnectNotice(page)).toHaveCount(0);
});

test("returning to a hidden tab gives the stream time to resume before reporting a stall", async ({ page }) => {
  await page.clock.install();
  const { rows } = await openLiveOverview(page);
  const lastLedgerAt = await page.evaluate(() => Date.now());
  await publish(page, [latest], [], { lastLedgerAt });
  await page.clock.runFor(1100);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);

  const setHidden = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await setHidden(true);
  await page.clock.fastForward(35_000);
  await setHidden(false);
  await publish(page, [], [], { lastLedgerAt, ledgerState: "connecting", transactionState: "connecting" });
  await page.clock.runFor(1100);
  await expect(reconnectNotice(page)).toHaveCount(0);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);

  // Neither the worker nor the older REST snapshot can make a stalled feed live.
  await page.clock.fastForward(26_000);
  await expect(reconnectNotice(page)).toBeVisible();
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);
});

test("a stalled stream recovers through a fresh snapshot while keeping prior rows", async ({ page }) => {
  await page.clock.install();
  let snapshot = [head, tail];
  const { rows } = await openLiveOverview(page, () => snapshot);
  await publish(page, [latest]);
  await page.clock.runFor(1100);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);
  const recovered = ledger(latest.sequence + 1);
  snapshot = [recovered];
  await page.clock.fastForward(26_000);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", recovered.paging_token);
  await page.clock.runFor(1100);
  await expect(reconnectNotice(page)).toHaveCount(0);
  await expect(rows).toHaveCount(4);
});

test("snapshot fallback polls on its regular cadence after the initial successful read", async ({ page }) => {
  await page.clock.install();
  let newest = head;
  let ledgerReads = 0;
  await page.route("**/api/orion/**", route => {
    const url = new URL(route.request().url());
    const ledgers = url.pathname === "/api/orion/ledgers";
    if (ledgers && url.searchParams.get("limit") === "60") ledgerReads++;
    const records = ledgers ? [newest, tail] : url.pathname === "/api/orion/transactions" ? [restTransaction] : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await page.addInitScript(() => { Object.defineProperty(window, "SharedWorker", { value: undefined }); });
  await page.goto("/");

  const rows = page.getByRole("region", { name: "Latest ledgers", exact: true }).locator('[data-slot="ledger-activity-row"]');
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", head.paging_token);
  await page.clock.runFor(1100);
  expect(ledgerReads).toBe(1);

  newest = latest;
  await page.clock.fastForward(10_000);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);
  expect(ledgerReads).toBe(2);
});

test("an invalid live snapshot shows a clear error and retry restores the feed", async ({ page }) => {
  let malformed = true;
  await page.route("**/api/orion/**", route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/orion/ledgers" && malformed) {
      return route.fulfill({ json: { detail: "Temporary provider response" } });
    }
    const records = pathname === "/api/orion/ledgers" ? [head, tail] : pathname === "/api/orion/transactions" ? [restTransaction] : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await installLiveWorker(page);
  await page.goto("/");

  const notice = page.getByRole("alert").filter({ hasText: "Connection unavailable" });
  await expect(notice).toContainText("The live ledger feed returned an invalid response. Please try again.");
  await expect(page.locator("html")).not.toHaveAttribute("data-worker-subscriptions");

  malformed = false;
  await notice.getByRole("button", { name: "Retry now", exact: true }).click();
  await expect(notice).toHaveCount(0);
  const rows = page.getByRole("region", { name: "Latest ledgers", exact: true }).locator('[data-slot="ledger-activity-row"]');
  await expect(rows).toHaveCount(2);
  await expect(page.locator("html")).toHaveAttribute("data-worker-ledger-cursor", head.paging_token);
});

test("the live network shows same-cursor enrichment and late ledgers", async ({ page }) => {
  const { rows } = await openLiveOverview(page);
  const late = ledger(65361579);
  await publish(page, [latest]);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", String(latest.sequence));

  const enriched = { id: head.id, paging_token: head.paging_token, operation_count: 25 };
  await publish(page, [latest, enriched, late]);
  await expect.poll(() => rows.evaluateAll(elements => elements.map(row => [
    row.getAttribute("data-ledger-sequence"), row.querySelector('[data-slot="activity-operation-count"]')?.textContent,
  ])), { timeout: 5000 }).toEqual([
    [String(latest.sequence), "14 ops"], [String(head.sequence), "25 ops"],
    [String(late.sequence), "14 ops"], [String(tail.sequence), "14 ops"],
  ]);
  await expect(rows.nth(1).locator('[data-slot="activity-transaction-count"]')).toHaveText("12 tx");
});

function ledgerHeaders() {
  const fixture = JSON.parse(readFileSync("tests/fixtures/ledger-headers.json", "utf8")) as {
    records: { sequence: number; closed_at: string; header_xdr: string }[];
  };
  return fixture.records.map(row => ({ ...ledger(row.sequence), ...row }));
}

test("Validators fill a gap when a late live ledger supplies its header", async ({ page }) => {
  const [next, initial, gap, ...older] = ledgerHeaders().slice(0, 12);
  const sparse = [initial, { ...gap, header_xdr: undefined }, ...older];
  let windowReads = 0;
  await page.route("**/api/orion/**", (route) => {
    const url = new URL(route.request().url());
    const isLedgers = url.pathname === "/api/orion/ledgers";
    if (isLedgers && url.searchParams.get("limit") === "200") windowReads++;
    return route.fulfill({ json: { _embedded: { records: isLedgers ? sparse : [] }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await installLiveWorker(page);
  await page.goto("/validators");
  await expect(page.locator("html")).toHaveAttribute("data-worker-subscriptions", "1");
  const leaders = page.getByRole("article", { name: "Latest leaders", exact: true });
  const gapLink = leaders.locator(`a[href="/ledgers/${gap.sequence}"]`);
  await expect(leaders.getByRole("link").first()).toHaveAttribute("href", `/ledgers/${initial.sequence}`);
  await expect(gapLink).toHaveCount(0);
  // The automatic REST repair returns the same sparse window.
  await expect.poll(() => windowReads).toBe(2);

  await publish(page, [next, gap]);
  await expect(leaders.getByRole("link").first()).toHaveAttribute("href", `/ledgers/${next.sequence}`);
  await expect(gapLink).toBeVisible({ timeout: 3000 });
  expect(windowReads).toBe(2);
});

test("Validators wait for coordinated retry before repairing a rate-limited leader window", async ({ page }) => {
  const ledgers = ledgerHeaders();
  let windowRows = ledgers.slice(36, 44);
  let windowReads = 0, limited = true;
  const isWindow = (url: URL) => url.pathname === "/api/orion/ledgers" && url.searchParams.get("limit") === "200";
  await page.clock.install();
  await page.route("**/api/orion/**", route => {
    const url = new URL(route.request().url());
    if (isWindow(url) && ++windowReads > 1 && limited) {
      return route.fulfill({ status: 429, headers: { "Retry-After": "15" }, json: { detail: "Leader-window read is limited" } });
    }
    const records = url.pathname === "/api/orion/ledgers" ? windowRows : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await installLiveWorker(page);
  await page.goto("/validators");
  await expect(page.locator("html")).toHaveAttribute("data-worker-subscriptions", "1");
  const latest = page.getByRole("article", { name: "Latest leaders", exact: true }).getByRole("link").first();
  await expect(latest).toHaveAttribute("href", `/ledgers/${windowRows[0].sequence}`);
  expect(windowReads).toBe(1);

  const advance = async (record: ReturnType<typeof ledgerHeaders>[number]) => {
    const sparse = { ...record, header_xdr: undefined };
    await publish(page, [sparse]);
    await page.clock.fastForward(1001);
    await expect(page.locator('a[aria-label^="View ledger #"]')).toHaveAttribute("href", `/ledgers/${record.sequence}`);
  };
  await advance(ledgers[24]);
  const dialog = page.getByRole("dialog", { name: "Updates temporarily paused", exact: true });
  await expect(dialog.getByRole("button", { name: /^Retry in / })).toBeDisabled();
  await dialog.getByRole("button", { name: "Keep browsing", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(windowReads).toBe(2);

  await Promise.all([
    expect(page.waitForRequest(request => isWindow(new URL(request.url())), { timeout: 1500 })).rejects.toThrow("Timeout"),
    advance(ledgers[12]),
  ]);
  expect(windowReads).toBe(2);
  await expect(latest).toHaveAttribute("href", `/ledgers/${windowRows[0].sequence}`);

  limited = false;
  windowRows = ledgers.slice(12, 44);
  await page.clock.fastForward(15_001);
  await page.locator('[data-slot="rate-limit-notice"]').getByRole("button", { name: "Try again", exact: true }).click();
  await expect(latest).toHaveAttribute("href", `/ledgers/${ledgers[12].sequence}`);
  expect(windowReads).toBe(3);

  windowRows = ledgers.slice(0, 44);
  await advance(ledgers[0]);
  await expect(latest).toHaveAttribute("href", `/ledgers/${ledgers[0].sequence}`);
  expect(windowReads).toBe(4);
});

test("resuming live updates preserves the newer observed window and exact worker cursors", async ({ page }) => {
  const { root, rows } = await openLiveOverview(page);
  await expect(root).toHaveAttribute("data-worker-ledger-cursor", head.paging_token);
  await expect(root).toHaveAttribute("data-worker-transaction-cursor", restTransaction.paging_token);
  await publish(page, [latest], [liveTransaction]);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);
  await expect(rows).toHaveCount(3);
  const toggle = page.getByRole("switch", { name: "Live updates", exact: true });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token);

  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(root).toHaveAttribute("data-worker-subscriptions", "2");
  await expect.soft(rows.first()).toHaveAttribute("data-ledger-sequence", latest.paging_token, { timeout: 1500 });
  await expect.soft(rows).toHaveCount(3, { timeout: 1500 });
  await expect.soft(root).toHaveAttribute("data-worker-ledger-cursor", latest.paging_token, { timeout: 1500 });
  await expect.soft(root).toHaveAttribute("data-worker-transaction-cursor", liveTransaction.paging_token, { timeout: 1500 });
});
