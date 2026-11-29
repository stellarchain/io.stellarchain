import { expect, test, type Page } from "@playwright/test";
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

async function openLiveOverview(page: Page) {
  await page.route("**/api/horizon/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const records = pathname === "/api/horizon/ledgers" ? [head, tail] : pathname === "/api/horizon/transactions" ? [restTransaction] : [];
    return route.fulfill({ json: { _embedded: { records }, _links: {} } });
  });
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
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
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-worker-subscriptions", "1");
  const rows = page.getByRole("region", { name: "Latest ledgers", exact: true }).locator('[data-slot="ledger-activity-row"]');
  await expect(rows).toHaveCount(2);
  return { root, rows };
}

type LiveRecord = { id: string; paging_token: string };
const publish = (page: Page, ledgers: LiveRecord[], transactions: LiveRecord[] = []) => page.evaluate(data => {
  window.dispatchEvent(new CustomEvent("fixture-live-batch", { detail: {
    type: "batch", ...data, lastLedgerAt: Date.now(), ledgerState: "live", transactionState: "live", received: data.ledgers.length,
  } }));
}, { ledgers, transactions });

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
