import { test } from "node:test";
import assert from "node:assert/strict";
import { ledgerCloseIntervals } from "../src/lib/ledger-capacity";
import { nextClose, pulseBars, pulseRecords, TARGET_CLOSE_MS } from "../src/lib/overview-pulse";
import type { Ledger, Transaction } from "../src/lib/stellar-model";

const T = Date.parse("2026-11-08T12:00:00Z");
const ledger = (sequence: number, at: number, ok = 10, failed = 1, ops = 20): Ledger => ({
  id: String(sequence), paging_token: String(sequence), sequence, hash: "h" + sequence,
  closed_at: new Date(at).toISOString(), successful_transaction_count: ok,
  failed_transaction_count: failed, operation_count: ops, base_fee_in_stroops: 100,
  base_reserve_in_stroops: 5000000, protocol_version: 23,
});
const tx = (hash: string, fee: string): Transaction => ({
  id: hash, paging_token: hash, hash, ledger: 1, successful: true,
  source_account: "G", fee_charged: fee, operation_count: 1, created_at: new Date(T).toISOString(),
});

test("bars are deduplicated, oldest first, capped, with close intervals for contiguous ledgers", () => {
  const bars = pulseBars([ledger(3, T + 10000), ledger(1, T), ledger(2, T + 5000), ledger(2, T + 5000), ledger(5, T + 20000)], 3);
  assert.deepEqual(bars.map((b) => b.sequence), [2, 3, 5]);
  assert.deepEqual(bars.map((b) => b.close), [5, 5, null]);
  assert.deepEqual(pulseBars([]), []);
});
test("only adjacent ledgers with increasing valid timestamps contribute a close interval", () => {
  const ledgers = [ledger(1, T), ledger(2, T + 5000), ledger(3, T + 5000),
    ledger(4, T + 1000), ledger(6, T + 20000),
    { ...ledger(7, T), closed_at: "invalid" }, ledger(8, T + 30000), ledger(9, T + 35000)];
  const observed = ledgerCloseIntervals(ledgers);
  const bars = pulseBars(ledgers);
  assert.deepEqual([...observed], [[2, 5], [9, 5]]);
  assert.deepEqual(bars.map(bar => bar.close), bars.map(bar => observed.get(bar.sequence) ?? null));
  assert.equal(pulseRecords(bars, []).fastest?.sequence, 2);
});
test("next close uses the observed mean interval and reports progress and overdue", () => {
  const bars = pulseBars([ledger(1, T), ledger(2, T + 6000), ledger(3, T + 12000)]);
  const half = nextClose(bars, T + 15000)!;
  assert.equal(half.sequence, 4);
  assert.equal(half.interval, 6000);
  assert.equal(half.progress, 0.5);
  assert.equal(half.remaining, 3000);
  assert.equal(half.overdue, false);
  const late = nextClose(bars, T + 20000)!;
  assert.equal(late.progress, 1);
  assert.equal(late.remaining, 0);
  assert.equal(late.overdue, true);
});
test("next close falls back to the target interval and handles an empty window", () => {
  assert.equal(nextClose(pulseBars([ledger(9, T)]), T)!.interval, TARGET_CLOSE_MS);
  assert.equal(nextClose([], T), null);
});
test("records find the busiest ledger, fastest close and highest fee", () => {
  const bars = pulseBars([ledger(1, T, 5, 0, 10), ledger(2, T + 4000, 8, 2, 90), ledger(3, T + 9500, 3, 1, 30)]);
  const r = pulseRecords(bars, [tx("a", "100"), tx("b", "999999999999"), tx("c", "bad")]);
  assert.equal(r.busiest?.sequence, 2);
  assert.equal(r.fastest?.sequence, 2);
  assert.equal(r.priciest?.hash, "b");
  assert.equal(r.total, 19);
  assert.equal(r.failed, 3);
  const empty = pulseRecords([], []);
  assert.deepEqual([empty.busiest, empty.fastest, empty.priciest, empty.total], [null, null, null, 0]);
});
