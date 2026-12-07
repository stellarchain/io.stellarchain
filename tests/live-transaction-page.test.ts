import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  LIVE_TRANSACTION_FIELDS, liveSnapshotCollection, liveSnapshotPath, liveTransactionPage, parseLiveSnapshotRecords,
} from "../src/lib/live-snapshot-read";
import { toTransaction } from "../src/lib/stellar";
import type { Transaction } from "../src/lib/stellar-model";

const origin = "https://pubnet.stellarchain.io";
const record = (index: number, extra: Record<string, unknown> = {}) => {
  const hash = index.toString(16).padStart(64, "0");
  return {
    id: hash, hash, paging_token: String(BigInt("9007199254740993") + BigInt(index)), ledger: 65873320, successful: index % 2 === 0,
    source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", fee_charged: "184467440737095516",
    operation_count: 1, created_at: "2026-12-07T10:00:00Z", ...extra,
  };
};

test("the live transaction page is the newest 120, failed ones included", () => {
  assert.equal(liveSnapshotPath("transactions"), "/transactions?include_failed=true&limit=120&order=desc");
  assert.equal(liveSnapshotCollection(new URL(origin + liveSnapshotPath("transactions"))), "transactions");
  assert.equal(liveSnapshotCollection(new URL(origin + liveSnapshotPath("ledgers"))), "ledgers");
});

test("another page of transactions is not the live page", () => {
  for (const query of ["include_failed=true&limit=80&order=desc", "include_failed=true&limit=50&order=desc",
    "limit=120&order=desc", "include_failed=true&limit=120&order=asc", "cursor=1&include_failed=true&limit=120&order=desc"]) {
    assert.equal(liveSnapshotCollection(new URL(`${origin}/transactions?${query}`)), undefined, query);
  }
});

test("the page keeps what a row shows and drops the envelope, result, meta, memo and links", () => {
  const full = record(1, {
    envelope_xdr: "A".repeat(4000), result_xdr: "B".repeat(400), result_meta_xdr: "C".repeat(6000), fee_meta_xdr: "D".repeat(400),
    memo: "hello", memo_type: "text", signatures: ["sig"], max_fee: "1000", fee_account: "GFEE", _links: { self: { href: "x" } },
  });
  const page = liveTransactionPage([full]);
  const [row] = JSON.parse(page)._embedded.records;
  assert.deepEqual(Object.keys(row), [...LIVE_TRANSACTION_FIELDS]);
  assert.deepEqual(row, record(1));
  assert.ok(page.length * 20 < JSON.stringify(full).length, `${page.length} bytes for a row of ${JSON.stringify(full).length}`);
});

test("cursors and fees beyond double precision, a failed outcome and the order all survive", () => {
  const records = [record(3), record(2), record(1)];
  const rows = JSON.parse(liveTransactionPage(records))._embedded.records;
  assert.deepEqual(rows.map((row: Transaction) => row.paging_token), ["9007199254740996", "9007199254740995", "9007199254740994"]);
  assert.equal(rows[0].fee_charged, "184467440737095516");
  assert.deepEqual(rows.map((row: Transaction) => row.successful), [false, true, false]);
});

test("what the relay serves is what the page admits", () => {
  const records = Array.from({ length: 120 }, (_, index) => record(120 - index, { envelope_xdr: "AAAA", _links: {} }));
  const served: unknown = JSON.parse(liveTransactionPage(records));
  const admitted = parseLiveSnapshotRecords<Transaction>("transactions", served).map(toTransaction);
  assert.equal(admitted.length, 120);
  assert.deepEqual(admitted[0], record(120));
  assert.deepEqual(admitted.at(-1), record(1));
});

test("an empty network yields an empty page", () => {
  assert.equal(liveTransactionPage([]), '{"_embedded":{"records":[]}}');
  assert.deepEqual(parseLiveSnapshotRecords("transactions", JSON.parse(liveTransactionPage([]))), []);
});

test("a page longer than the window, or a row missing what it shows, is refused", () => {
  const tooMany = { _embedded: { records: Array.from({ length: 121 }, (_, index) => record(index)) } };
  assert.throws(() => parseLiveSnapshotRecords("transactions", tooMany), /live transaction feed returned an invalid response/);
  for (const field of LIVE_TRANSACTION_FIELDS) {
    const partial = Object.fromEntries(Object.entries(record(1)).filter(([key]) => key !== field));
    assert.throws(() => parseLiveSnapshotRecords("transactions", { _embedded: { records: [partial] } }), /invalid response/, field);
  }
});
