import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ledgerCapacity, ledgerCloseIntervals, ledgerWindowStats } from "../src/lib/ledger-capacity";
import { toLedger } from "../src/lib/stellar";
import { mergeRecords, type Ledger } from "../src/lib/stellar-model";

const ledger = {
  id: "a", hash: "a".repeat(64), paging_token: "100", sequence: 100,
  closed_at: "2026-11-14T12:00:10Z", successful_transaction_count: 135,
  failed_transaction_count: 349, operation_count: 265, tx_set_operation_count: 831,
  max_tx_set_size: 1000, base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000,
  protocol_version: 29,
};
test("capacity counts the entire transaction set rather than applied operations or transactions", () => {
  assert.deepEqual(ledgerCapacity(ledger), { used: 831, limit: 1000, percent: 83.1, barValue: 83.1, unit: "operations" });
});
test("normalization retains capacity fields for live ledger snapshots", () => {
  const normalized = toLedger(ledger as unknown as Parameters<typeof toLedger>[0]);
  assert.equal(ledgerCapacity(normalized)?.used, 831);
  assert.equal(ledgerCapacity(normalized)?.limit, 1000);
});
test("null and omitted live ledger observations do not erase known ledger evidence", () => {
  const project = (fields: Partial<Ledger>) => toLedger({ ...ledger, ...fields } as unknown as Parameters<typeof toLedger>[0]);
  const observed = [project({ header_xdr: "AAAA" })];
  const sparse = project({ tx_set_operation_count: undefined, max_tx_set_size: undefined });
  const unavailable = project({ tx_set_operation_count: null, max_tx_set_size: null, header_xdr: null });

  assert.strictEqual(mergeRecords(observed, [sparse, unavailable], 60), observed);
  assert.equal(ledgerCapacity(observed[0])?.used, 831);
  assert.equal(observed[0].header_xdr, "AAAA");
  assert.equal(ledgerCapacity(unavailable), null);

  const refreshed = mergeRecords(observed, [project({ tx_set_operation_count: 0, max_tx_set_size: 2000, header_xdr: "BBBB" })], 60);
  assert.equal(ledgerCapacity(refreshed[0])?.used, 0);
  assert.equal(ledgerCapacity(refreshed[0])?.limit, 2000);
  assert.equal(refreshed[0].header_xdr, "BBBB");
});
test("zero capacity use is real data; missing, invalid and legacy inputs are distinguished", () => {
  assert.equal(ledgerCapacity({ ...ledger, tx_set_operation_count: 0 })?.percent, 0);
  for (const changes of [
    { tx_set_operation_count: undefined }, { tx_set_operation_count: null },
    { tx_set_operation_count: -1 }, { tx_set_operation_count: 0.5 },
    { max_tx_set_size: 0 }, { max_tx_set_size: undefined }, { max_tx_set_size: NaN },
    { protocol_version: 0 },
  ]) assert.equal(ledgerCapacity({ ...ledger, ...changes } as Ledger), null);
  assert.deepEqual(ledgerCapacity({ ...ledger, protocol_version: 10 }),
    { used: 484, limit: 1000, percent: 48.4, barValue: 48.4, unit: "transactions" });
});
test("usage above the advertised limit keeps its real percentage but bounds the graphic", () => {
  assert.equal(ledgerCapacity({ ...ledger, tx_set_operation_count: 1200 })?.percent, 120);
  assert.equal(ledgerCapacity({ ...ledger, tx_set_operation_count: 1200 })?.barValue, 100);
});
test("close intervals require adjacent ledger sequences and valid increasing timestamps", () => {
  const rows = [ledger,
    { ...ledger, sequence: 99, closed_at: "2026-11-14T12:00:05Z" },
    { ...ledger, sequence: 97, closed_at: "2026-11-14T12:00:00Z" },
    { ...ledger, sequence: 96, closed_at: "invalid" },
  ];
  assert.deepEqual([...ledgerCloseIntervals(rows)], [[100, 5]]);
  const stats = ledgerWindowStats(rows);
  assert.equal(stats.averageCloseSeconds, 5);
  assert.equal(stats.intervalCount, 1);
  assert.equal(ledgerWindowStats([ledger]).averageCloseSeconds, null);
});
test("window execution percentages are weighted by transactions and empty is unavailable", () => {
  const stats = ledgerWindowStats([ledger, { ...ledger, successful_transaction_count: 1, failed_transaction_count: 0 }]);
  assert.equal(stats.transactions, 485);
  assert.equal(stats.successful, 136);
  assert.equal(stats.failed, 349);
  assert.equal(stats.successPercent, 136 / 485 * 100);
  assert.equal(ledgerWindowStats([]).transactions, null);
  assert.equal(ledgerWindowStats([{ ...ledger, successful_transaction_count: 0, failed_transaction_count: 0 }]).successPercent, null);
});
