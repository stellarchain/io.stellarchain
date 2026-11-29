import assert from "node:assert/strict";
import test from "node:test";
import { ledgerTransactionRequest, parseLedgerTransactionPage, validateLedgerTransactionContinuation } from "../src/lib/ledger-transaction-read";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const ledger = 123;
const path = `/ledgers/${ledger}/transactions?limit=50&order=desc&include_failed=true`;
const token = (sequence: number, index: number) => String((BigInt(sequence) << BigInt(32)) + (BigInt(index) << BigInt(12)));
const row = (index: number) => ({
  hash: index.toString(16).padStart(64, "a"), ledger,
  paging_token: token(ledger, index), successful: false, operation_count: 1,
  source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  created_at: "2026-11-29T12:00:00Z", fee_charged: "9007199254740993",
});
const page = (records: unknown[]) => ({ _embedded: { records }, has_more: false });

test("canonical ledger transaction requests keep their page size and opaque transport cursor", () => {
  assert.deepEqual(ledgerTransactionRequest(new URL(path, ORION_ORIGIN)), { ledger, limit: 50, cursor: null });
  const url = new URL(path.replace("limit=50", "limit=200"), ORION_ORIGIN);
  url.searchParams.set("cursor", "legacy + cursor/%");
  assert.deepEqual(ledgerTransactionRequest(url), { ledger, limit: 200, cursor: "legacy + cursor/%" });
  for (const invalid of [
    path.replace("limit=50", "limit=100"), path + "&limit=50", path + "&cursor=", path.replace("desc", "asc"),
    path.replace("include_failed=true", "include_failed=false"), path + "&cursor=" + token(ledger - 1, 1),
    "https://example.com" + path,
  ]) assert.equal(ledgerTransactionRequest(new URL(invalid, ORION_ORIGIN)), null, invalid);
});

test("ledger membership admits partial failed pages and optional legacy IDs without decoding XDR", () => {
  const legacy = { ...row(3), paging_token: "old + cursor/%", result_xdr: "fixture not decoded" };
  const has_more = true;
  const source = {
    _embedded: { records: [legacy] }, has_more, coverage: { complete: false },
    _links: { self: { href: path }, next: { href: path + "&cursor=" + encodeURIComponent(legacy.paging_token) } },
  };
  const parsed = parseLedgerTransactionPage(source, path);
  assert.deepEqual(parsed._embedded.records, [{ ...legacy, id: legacy.hash }]);
  assert.equal(parsed.has_more, has_more);
  assert.deepEqual(parsed.coverage, source.coverage);
  assert.deepEqual(parsed._links.next, source._links.next);
  assert.equal(parseLedgerTransactionPage(page([]), path)._embedded.records.length, 0);
});

test("ledger pages reject foreign rows or TOIDs, duplicate observations and misordered numeric cursors", () => {
  for (const records of [
    [row(3), { ...row(2), ledger: ledger - 1 }],
    [{ ...row(3), paging_token: token(ledger - 1, 3) }],
    [row(2), row(3)], [row(2), row(2)], [null],
    [{ ...row(3), fee_charged: "-100" }],
    Array.from({ length: 51 }, (_, i) => row(51 - i)),
  ]) assert.throws(() => parseLedgerTransactionPage(page(records), path), /could not be verified/);
  const cursor = token(ledger, 3);
  assert.throws(() => parseLedgerTransactionPage(page([row(3)]), `${path}&cursor=${cursor}`), /could not be verified/);
  assert.equal(parseLedgerTransactionPage(page([row(2)]), `${path}&cursor=${cursor}`)._embedded.records.length, 1);
});

test("ledger page links cannot change the declared ledger, request or continuation boundary", () => {
  const records = [row(2)];
  const next = path + "&cursor=" + records[0].paging_token;
  const valid = { _embedded: { records }, has_more: true, _links: { self: { href: path }, next: { href: next } } };
  assert.equal(parseLedgerTransactionPage(valid, path)._links.next?.href, next);
  for (const href of [next.replace("/123/", "/122/"), next.replace("limit=50", "limit=200"), path + "&cursor=other"]) {
    assert.throws(() => parseLedgerTransactionPage({ ...valid, _links: { ...valid._links, next: { href } } }, path), /could not be verified/);
  }
  assert.throws(() => parseLedgerTransactionPage({ _embedded: { records: [] }, has_more: true }, path), /could not be verified/);
});

test("individually valid pages cannot overwrite an earlier fee or transaction observation", () => {
  const first = row(3);
  const duplicate = { ...row(2), hash: first.hash.toUpperCase(), fee_charged: "1" };
  const accepted = parseLedgerTransactionPage(page([first]), path);
  const next = parseLedgerTransactionPage(page([duplicate]), `${path}&cursor=${first.paging_token}`);
  assert.throws(() => validateLedgerTransactionContinuation(accepted._embedded.records, next._embedded.records), /repeated a transaction/);
  assert.doesNotThrow(() => validateLedgerTransactionContinuation(accepted._embedded.records, [row(2)]));
});

test("an opaque page boundary does not erase earlier witnessed transaction order", () => {
  const first = row(3), legacy = { ...row(2), paging_token: "old + cursor/%" };
  const previous = parseLedgerTransactionPage(page([first, legacy]), path)._embedded.records;
  const cursorPath = `${path}&cursor=${encodeURIComponent(legacy.paging_token)}`;
  const repeated = parseLedgerTransactionPage(page([{ ...row(1), paging_token: first.paging_token }]), cursorPath);
  assert.throws(() => validateLedgerTransactionContinuation(previous, repeated._embedded.records), /repeated a transaction/);
  const ahead = parseLedgerTransactionPage(page([row(4)]), cursorPath);
  assert.throws(() => validateLedgerTransactionContinuation(previous, ahead._embedded.records), /out of order/);
  const older = parseLedgerTransactionPage(page([row(1)]), cursorPath);
  assert.doesNotThrow(() => validateLedgerTransactionContinuation(previous, older._embedded.records));
});
