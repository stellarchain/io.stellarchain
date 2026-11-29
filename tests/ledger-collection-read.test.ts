import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ledgerCollectionPath, ledgerCollectionRequest, parseLedgerCollectionPage,
  validateLedgerCollectionContinuation, validateLedgerCollectionRefresh,
} from "../src/lib/ledger-collection-read";
import { ledgerSequenceFromPagingToken, MAX_LEDGER_SEQUENCE } from "../src/lib/ledger-sequence";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const shifted = (sequence: number) => (BigInt(sequence) << BigInt(32)).toString();
const ledger = (sequence: number, pagingToken = shifted(sequence)) => ({
  sequence, paging_token: pagingToken,
  hash: sequence.toString(16).padStart(64, "0"),
  closed_at: "2026-11-07T23:25:42Z",
  successful_transaction_count: 99, failed_transaction_count: 1, operation_count: 100,
  base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, protocol_version: 23,
});
const url = (path = ledgerCollectionPath()) => new URL(path, ORION_ORIGIN);
const page = (records: unknown[], extra = {}) => ({ _embedded: { records }, ...extra });
const verify = (rows: unknown[], cursor?: string) => parseLedgerCollectionPage(page(rows), url(ledgerCollectionPath(cursor)));

test("ledger collection recognizes exact reader scope, blank head aliases, and opaque cursors", () => {
  assert.deepEqual(ledgerCollectionRequest(url("/ledgers?order=desc&cursor=&limit=50")), { cursor: null });
  const bookmark = "opaque/+ cursor";
  assert.deepEqual(ledgerCollectionRequest(url(ledgerCollectionPath(bookmark))), { cursor: bookmark });
  for (const path of [
    "/ledgers?limit=50&order=desc&order=desc",
    "/ledgers?limit=50&order=desc&limit=50",
    "/ledgers?limit=50&order=desc&fields=sequence",
    "/ledgers?limit=60&order=desc",
    "https://other.invalid/ledgers?limit=50&order=desc",
    "/ledgers?limit=50&order=desc#fragment",
  ]) assert.equal(ledgerCollectionRequest(url(path)), null, path);
});

test("ledger tokens witness sequence independently of the exact wire cursor", () => {
  assert.equal(ledgerSequenceFromPagingToken("000123"), 123);
  assert.equal(ledgerSequenceFromPagingToken("000" + shifted(MAX_LEDGER_SEQUENCE)), MAX_LEDGER_SEQUENCE);
  assert.equal(ledgerSequenceFromPagingToken("4294967296"), 1);
  for (const token of ["0", "4294967297", "18446744073709551616", "opaque", 123]) {
    assert.equal(ledgerSequenceFromPagingToken(token), null);
  }
  const newer = ledger(100, "000100"), older = { ...ledger(99), tx_set_operation_count: null, max_tx_set_size: 0 };
  const href = ledgerCollectionPath(older.paging_token);
  const result = parseLedgerCollectionPage(page([newer, older], {
    coverage: { complete: false }, has_more: true,
    _links: { self: { href: "/ledgers?order=desc&limit=50" }, next: { href }, prev: { href: "/ledgers?order=asc&limit=50" } },
  }), url());
  assert.deepEqual(result._embedded.records, [{ ...newer, id: newer.hash }, { ...older, id: older.hash }]);
  assert.deepEqual(result.coverage, { complete: false });
  assert.deepEqual(result._links, {
    self: { href: "/ledgers?order=desc&limit=50" }, next: { href }, prev: { href: "/ledgers?order=asc&limit=50" },
  });
});

test("ledger collection rejects bad rows, ordering, active links, and repointed request evidence", () => {
  const row = ledger(100), valid = [row, ledger(99)];
  for (const badRows of [
    [null], [ledger(MAX_LEDGER_SEQUENCE + 1)], [ledger(100, "99")],
    [{ ...row, closed_at: "not a recorded close" }],
    [{ ...row, failed_transaction_count: -1 }],
    [{ ...row, successful_transaction_count: Number.MAX_SAFE_INTEGER, failed_transaction_count: 2 }],
    [row, row],
    [ledger(99), row],
    [row, { ...ledger(99), hash: row.hash }],
    Array.from({ length: 51 }, (_, i) => ledger(100 - i)),
  ]) assert.throws(() => verify(badRows), /ledger page could not be verified/);
  assert.throws(() => verify([row], shifted(100)), /could not be verified/);
  assert.throws(() => verify([row], "000100"), /could not be verified/);
  assert.doesNotThrow(() => verify([row], "retained-bookmark"));
  const wrongLinks = [
    { next: { href: "/transactions?limit=50&order=desc&cursor=" + shifted(99) } },
    { next: { href: ledgerCollectionPath("99") } },
    { next: { href: "https://other.invalid" + ledgerCollectionPath(shifted(99)) } },
    { self: { href: ledgerCollectionPath("other") } },
  ];
  for (const links of wrongLinks) {
    assert.throws(() => parseLedgerCollectionPage(page(valid, { _links: links }), url()), /could not be verified/);
  }
  assert.throws(() => parseLedgerCollectionPage(page([], { has_more: true }), url()), /could not be verified/);
  assert.doesNotThrow(() => parseLedgerCollectionPage(page(valid, { _links: wrongLinks[0], has_more: false }), url()));
});

test("ledger collection accepts an archive row without a base reserve", () => {
  const observed: Partial<ReturnType<typeof ledger>> = ledger(100);
  delete observed.base_reserve_in_stroops;
  const row = verify([observed])._embedded.records[0];
  assert.equal(row.sequence, observed.sequence);
  assert.equal(Object.hasOwn(row, "base_reserve_in_stroops"), false);
});

test("cross-page ledger admission keeps finalized sequence and hash membership", () => {
  const retained = verify([ledger(100), ledger(99, "99")]);
  assert.doesNotThrow(() => validateLedgerCollectionContinuation(retained, verify([ledger(98)], "99")));
  assert.throws(() => validateLedgerCollectionContinuation(retained, verify([ledger(99), ledger(98)], "opaque")), /loaded ledgers/);
  assert.throws(() => validateLedgerCollectionContinuation(retained, verify([{ ...ledger(98), hash: ledger(100).hash }], "99")), /loaded ledgers/);
  assert.doesNotThrow(() => validateLedgerCollectionRefresh(retained, verify([ledger(101), ledger(100, "100")])));
  assert.doesNotThrow(() => validateLedgerCollectionRefresh(retained,
    verify([{ ...ledger(100), closed_at: "2026-11-08T00:25:42+01:00" }])));
  assert.throws(() => validateLedgerCollectionRefresh(retained,
    verify([{ ...ledger(100), closed_at: "2026-11-07T23:25:42.0001Z" }])), /contradicts a loaded ledger/);
  assert.throws(() => validateLedgerCollectionRefresh(retained,
    verify([{ ...ledger(100), hash: "a".repeat(64) }])), /contradicts a loaded ledger/);
  assert.throws(() => validateLedgerCollectionRefresh(retained,
    verify([{ ...ledger(101), hash: ledger(100).hash }])), /contradicts a loaded ledger/);
});
