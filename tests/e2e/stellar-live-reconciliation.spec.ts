import { expect, test } from "@playwright/test";
import { emptyDirectory } from "./scoped-row-fixtures";

const ledger = (sequence: number) => ({
  id: String(sequence), paging_token: String(sequence), sequence,
  hash: sequence.toString(16).padStart(64, "0"), closed_at: "2026-11-14T12:00:20Z",
  successful_transaction_count: 12, failed_transaction_count: 0, operation_count: 14,
  max_tx_set_size: 1000, base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
  protocol_version: 29, _links: {},
});

test("the live network shows same-cursor enrichment and late ledgers", async ({ page }) => {
  const head = ledger(65361580);
  const tail = ledger(65361578);
  const latest = ledger(65361581);
  const late = ledger(65361579);
  await page.route("**/api/horizon/**", route => route.fulfill({ json: {
    _embedded: { records: new URL(route.request().url()).pathname === "/api/horizon/ledgers" ? [head, tail] : [] }, _links: {},
  } }));
  await page.route("**/api/directory", route => route.fulfill({ json: emptyDirectory }));
  await page.addInitScript(() => {
    class FixtureWorker {
      port = {
        onmessage: null as null | ((event: MessageEvent) => void),
        start() {},
        close() {},
        postMessage: (message: { type: string }) => {
          if (message.type !== "subscribe") return;
          window.addEventListener("fixture-live-batch", event => {
            if (event instanceof CustomEvent) this.port.onmessage?.(new MessageEvent("message", { data: event.detail }));
          });
          queueMicrotask(() => this.port.onmessage?.(new MessageEvent("message", { data: { type: "ready" } })));
          document.documentElement.dataset.workerSubscribed = "true";
        },
      };
    }
    Object.assign(window, { SharedWorker: FixtureWorker });
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-worker-subscribed", "true");
  const rows = page.getByRole("region", { name: "Latest ledgers", exact: true }).locator('[data-slot="ledger-activity-row"]');
  await expect(rows).toHaveCount(2);
  const publish = (ledgers: { id: string; paging_token: string }[]) => page.evaluate(data => {
    window.dispatchEvent(new CustomEvent("fixture-live-batch", { detail: {
      type: "batch", ledgers: data, transactions: [], lastLedgerAt: Date.now(), ledgerState: "live", transactionState: "live", received: data.length,
    } }));
  }, ledgers);
  await publish([latest]);
  await expect(rows.first()).toHaveAttribute("data-ledger-sequence", String(latest.sequence));

  const enriched = { id: head.id, paging_token: head.paging_token, operation_count: 25 };
  await publish([latest, enriched, late]);
  await expect.poll(() => rows.evaluateAll(elements => elements.map(row => [
    row.getAttribute("data-ledger-sequence"), row.querySelector('[data-slot="activity-operation-count"]')?.textContent,
  ])), { timeout: 5000 }).toEqual([
    [String(latest.sequence), "14 ops"], [String(head.sequence), "25 ops"],
    [String(late.sequence), "14 ops"], [String(tail.sequence), "14 ops"],
  ]);
  await expect(rows.nth(1).locator('[data-slot="activity-transaction-count"]')).toHaveText("12 tx");
});
