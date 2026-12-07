import type { Page } from "@playwright/test";
import type { LiveBatch } from "../../src/lib/stellar-live";

/** A closed ledger as the live feed delivers it; `transactions` is how many it carried. */
export const ledger = (sequence: number, transactions = 12) => ({
  id: String(sequence), paging_token: String(sequence), sequence,
  hash: sequence.toString(16).padStart(64, "0"), closed_at: "2026-11-14T12:00:20Z",
  successful_transaction_count: transactions, failed_transaction_count: 0, operation_count: 14,
  max_tx_set_size: 1000, base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
  protocol_version: 29, _links: {},
});

/** A row of the newest-transactions page, in the fields the relay serves. */
export const transaction = (suffix: string, paging_token: string, ledgerSequence: number) => ({
  id: suffix.padStart(64, "0"), hash: suffix.padStart(64, "0"), paging_token,
  ledger: ledgerSequence, successful: true,
  source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
  fee_charged: "100", operation_count: 1, created_at: "2026-11-14T12:00:20Z",
});

export const LIVE_TRANSACTIONS_PATH = "/api/orion/transactions?include_failed=true&limit=120&order=desc";

/**
 * Replaces the origin's shared worker with one the test drives. It records each
 * subscription on <html> and delivers the batches `publish` sends.
 */
export async function installLiveWorker(page: Page) {
  await page.addInitScript(() => {
    let subscriptions = 0;
    const sent: unknown[] = [];
    class FixtureWorker {
      port = {
        onmessage: null as null | ((event: MessageEvent) => void),
        start() {},
        close() {},
        postMessage: (message: { type: string; ledgersCursor: string }) => {
          sent.push(message);
          if (message.type !== "subscribe") return;
          window.addEventListener("fixture-live-batch", event => {
            if (event instanceof CustomEvent) this.port.onmessage?.(new MessageEvent("message", { data: event.detail }));
          });
          queueMicrotask(() => this.port.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
          const { dataset } = document.documentElement;
          dataset.workerSubscriptions = String(++subscriptions);
          dataset.workerLedgerCursor = message.ledgersCursor;
        },
      };
    }
    Object.assign(window, { SharedWorker: FixtureWorker, liveWorkerMessages: sent });
  });
}

/** Everything the page has told the worker, in order. */
export const workerMessages = (page: Page) =>
  page.evaluate(() => (window as unknown as { liveWorkerMessages: Record<string, unknown>[] }).liveWorkerMessages);

type LiveRecord = { id: string; paging_token: string };
type BatchStatus = Partial<Pick<LiveBatch, "ledgerState" | "lastLedgerAt">>;
/** Delivers closed ledgers to the page as the worker would. */
export const publish = (page: Page, ledgers: LiveRecord[], status: BatchStatus = {}) => page.evaluate(data => {
  window.dispatchEvent(new CustomEvent("fixture-live-batch", { detail: {
    type: "batch", ledgers: data.ledgers,
    lastLedgerAt: Date.now(), ledgerState: "live", received: data.ledgers.length, ...data.status,
  } }));
}, { ledgers, status });
