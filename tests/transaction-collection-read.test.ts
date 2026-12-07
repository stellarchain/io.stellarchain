import assert from "node:assert/strict";
import test from "node:test";
import {
  GLOBAL_TRANSACTION_COLLECTION_PATH, ledgerTransactionCollectionPath, transactionCollectionRequest, parseTransactionCollectionPage,
  transactionRowPage, validateTransactionCollectionContinuation, validateTransactionCollectionRefresh,
} from "../src/lib/transaction-collection-read";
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
  assert.deepEqual(transactionCollectionRequest(new URL(path, ORION_ORIGIN)), { ledger, limit: 50, cursor: null });
  const url = new URL(path.replace("limit=50", "limit=200"), ORION_ORIGIN);
  url.searchParams.set("cursor", "legacy + cursor/%");
  assert.deepEqual(transactionCollectionRequest(url), { ledger, limit: 200, cursor: "legacy + cursor/%" });
  for (const invalid of [
    path.replace("limit=50", "limit=100"), path + "&limit=50", path + "&cursor=", path.replace("desc", "asc"),
    path.replace("include_failed=true", "include_failed=false"), path + "&cursor=" + token(ledger - 1, 1),
    "https://example.com" + path,
  ]) assert.equal(transactionCollectionRequest(new URL(invalid, ORION_ORIGIN)), null, invalid);
});

test("global transaction collection scope matches its actual browser list", () => {
  const url = new URL(GLOBAL_TRANSACTION_COLLECTION_PATH, ORION_ORIGIN);
  assert.deepEqual(transactionCollectionRequest(url), { ledger: null, limit: 50, cursor: null });
  for (const wrong of [
    "/accounts/source" + GLOBAL_TRANSACTION_COLLECTION_PATH,
    "/contracts/contract" + GLOBAL_TRANSACTION_COLLECTION_PATH,
    GLOBAL_TRANSACTION_COLLECTION_PATH.replace("50", "80"),
    GLOBAL_TRANSACTION_COLLECTION_PATH + "&order=asc",
    GLOBAL_TRANSACTION_COLLECTION_PATH + "&join=operations",
    "https://example.com" + GLOBAL_TRANSACTION_COLLECTION_PATH,
  ]) assert.equal(transactionCollectionRequest(new URL(wrong, ORION_ORIGIN)), null, wrong);
});

test("global history rejects a ledger that contradicts exact transaction order", () => {
  const ledger = 65_737_175;
  const captured = { ...row(4), ledger, paging_token: "282339016756916224" };
  const older = { ...row(3), ledger: ledger - 1, paging_token: token(ledger - 1, 3) };
  const kept = parseTransactionCollectionPage(page([captured, older]), GLOBAL_TRANSACTION_COLLECTION_PATH);
  assert.deepEqual(kept._embedded.records, [
    { ...captured, id: captured.hash }, { ...older, id: older.hash },
  ]);
  for (const records of [
    [{ ...captured, ledger: 65_737_174 }],
    [{ ...captured, ledger: 4_294_967_296, paging_token: "old + cursor/%" }],
    [older, captured],
  ]) assert.throws(() => parseTransactionCollectionPage(page(records), GLOBAL_TRANSACTION_COLLECTION_PATH), /could not be verified/);
});

test("global history keeps opaque paging tokens, raw coverage and provider link directions", () => {
  const legacy = { ...row(3), paging_token: "old + cursor/%", result_xdr: "fixture not decoded" };
  const cursor = encodeURIComponent(legacy.paging_token);
  const next = "?limit=50&order=desc&include_failed=true&cursor=" + cursor;
  const prev = { href: next.replace("desc", "asc") };
  const source = { ...page([legacy]), coverage: { complete: false, minimum_ledger: 4 }, has_more: true,
    _links: { self: { href: "?limit=50&order=desc&include_failed=true" }, next: { href: next }, prev },
  };
  const parsed = parseTransactionCollectionPage(source, GLOBAL_TRANSACTION_COLLECTION_PATH);
  assert.deepEqual(parsed._embedded.records, [{ ...legacy, id: legacy.hash }]);
  assert.deepEqual(parsed.coverage, source.coverage);
  assert.deepEqual(parsed._links, source._links);
  assert.deepEqual(transactionCollectionRequest(new URL(next, ORION_ORIGIN + GLOBAL_TRANSACTION_COLLECTION_PATH)),
    { ledger: null, limit: 50, cursor: legacy.paging_token });
  for (const href of [next.replace("50", "200"), path + "&cursor=" + cursor, "https://example.com/transactions" + next]) {
    assert.throws(
      () => parseTransactionCollectionPage({ ...source, _links: { ...source._links, next: { href } } }, GLOBAL_TRANSACTION_COLLECTION_PATH),
      /could not be verified/,
    );
  }
});

test("ledger membership admits partial failed pages and optional legacy IDs without decoding XDR", () => {
  const legacy = { ...row(3), paging_token: "old + cursor/%", result_xdr: "fixture not decoded" };
  const has_more = true;
  const source = {
    _embedded: { records: [legacy] }, has_more, coverage: { complete: false },
    _links: { self: { href: path }, next: { href: path + "&cursor=" + encodeURIComponent(legacy.paging_token) } },
  };
  const parsed = parseTransactionCollectionPage(source, path);
  assert.deepEqual(parsed._embedded.records, [{ ...legacy, id: legacy.hash }]);
  assert.equal(parsed.has_more, has_more);
  assert.deepEqual(parsed.coverage, source.coverage);
  assert.deepEqual(parsed._links.next, source._links.next);
  assert.equal(parseTransactionCollectionPage(page([]), path)._embedded.records.length, 0);
});

test("ledger pages reject foreign rows or TOIDs, duplicate observations and misordered numeric cursors", () => {
  for (const records of [
    [row(3), { ...row(2), ledger: ledger - 1 }],
    [{ ...row(3), paging_token: token(ledger - 1, 3) }],
    [row(2), row(3)], [row(2), row(2)], [null],
    [{ ...row(3), fee_charged: "-100" }],
    Array.from({ length: 51 }, (_, i) => row(51 - i)),
  ]) assert.throws(() => parseTransactionCollectionPage(page(records), path), /could not be verified/);
  const cursor = token(ledger, 3);
  assert.throws(() => parseTransactionCollectionPage(page([row(3)]), `${path}&cursor=${cursor}`), /could not be verified/);
  assert.equal(parseTransactionCollectionPage(page([row(2)]), `${path}&cursor=${cursor}`)._embedded.records.length, 1);
});

test("a transaction collection rejects an explicitly contradictory outer identity", () => {
  const valid = row(3);
  for (const record of [
    { ...valid, id: row(2).hash },
    { ...valid, fee_bump_transaction: { hash: row(2).hash }, inner_transaction: { hash: valid.hash } },
  ]) assert.throws(() => parseTransactionCollectionPage(page([record]), path), /could not be verified/);
  const feeBump = { ...valid, id: valid.hash.toUpperCase(), fee_bump_transaction: { hash: valid.hash }, inner_transaction: { hash: row(2).hash } };
  assert.deepEqual(parseTransactionCollectionPage(page([feeBump]), path)._embedded.records, [feeBump]);
});

test("ledger page links cannot change the declared ledger, request or continuation boundary", () => {
  const records = [row(2)];
  const next = path + "&cursor=" + records[0].paging_token;
  const valid = { _embedded: { records }, has_more: true, _links: { self: { href: path }, next: { href: next } } };
  assert.equal(parseTransactionCollectionPage(valid, path)._links.next?.href, next);
  for (const href of [next.replace("/123/", "/122/"), next.replace("limit=50", "limit=200"), path + "&cursor=other"]) {
    assert.throws(() => parseTransactionCollectionPage({ ...valid, _links: { ...valid._links, next: { href } } }, path), /could not be verified/);
  }
  assert.throws(() => parseTransactionCollectionPage({ _embedded: { records: [] }, has_more: true }, path), /could not be verified/);
});

test("individually valid pages cannot overwrite an earlier fee or transaction observation", () => {
  const first = row(3);
  const duplicate = { ...row(2), hash: first.hash.toUpperCase(), fee_charged: "1" };
  const accepted = parseTransactionCollectionPage(page([first]), path);
  const next = parseTransactionCollectionPage(page([duplicate]), `${path}&cursor=${first.paging_token}`);
  assert.throws(() => validateTransactionCollectionContinuation(accepted._embedded.records, next._embedded.records), /repeated a transaction/);
  assert.doesNotThrow(() => validateTransactionCollectionContinuation(accepted._embedded.records, [row(2)]));
});

test("an opaque page boundary does not erase earlier witnessed transaction order", () => {
  const first = row(3), legacy = { ...row(2), paging_token: "old + cursor/%" };
  const previous = parseTransactionCollectionPage(page([first, legacy]), path)._embedded.records;
  const cursorPath = `${path}&cursor=${encodeURIComponent(legacy.paging_token)}`;
  const repeated = parseTransactionCollectionPage(page([{ ...row(1), paging_token: first.paging_token }]), cursorPath);
  assert.throws(() => validateTransactionCollectionContinuation(previous, repeated._embedded.records), /repeated a transaction/);
  const ahead = parseTransactionCollectionPage(page([row(4)]), cursorPath);
  assert.throws(() => validateTransactionCollectionContinuation(previous, ahead._embedded.records), /out of order/);
  const older = parseTransactionCollectionPage(page([row(1)]), cursorPath);
  assert.doesNotThrow(() => validateTransactionCollectionContinuation(previous, older._embedded.records));
});

test("a refresh cannot reassign either side of a witnessed transaction identity", () => {
  const first = row(3), second = row(2);
  const err = /contradicts a loaded transaction/;
  assert.throws(() => validateTransactionCollectionRefresh([first], [{ ...second, paging_token: first.paging_token }]), err);
  assert.throws(() => validateTransactionCollectionRefresh([first], [{ ...first, hash: first.hash.toUpperCase(), paging_token: second.paging_token }]), err);
  assert.doesNotThrow(() => validateTransactionCollectionRefresh([first], [row(4), { ...first, hash: first.hash.toUpperCase(), paging_token: `0${first.paging_token}` }]));
  assert.doesNotThrow(() => validateTransactionCollectionRefresh([first], [{ ...first, paging_token: "legacy + cursor/%" }]));
  assert.doesNotThrow(() => validateTransactionCollectionRefresh([{ ...first, paging_token: "old opaque cursor" }], [{ ...first, paging_token: second.paging_token }]));
});

test("a ledger's list and its fee figures name the same admitted page", () => {
  const head = ledgerTransactionCollectionPath(ledger);
  assert.equal(head, `/ledgers/${ledger}/transactions?limit=200&order=desc&include_failed=true`);
  assert.deepEqual(transactionCollectionRequest(new URL(head, ORION_ORIGIN)), { ledger, limit: 200, cursor: null });
  assert.equal(ledgerTransactionCollectionPath("123"), head);
});

test("a row page keeps what a row, its search and its export read, exactly", () => {
  const full = (index: number, extra: Record<string, unknown> = {}) => ({
    ...row(index), id: row(index).hash, envelope_xdr: "AAAA", result_xdr: "BBBB", result_meta_xdr: "CCCC", fee_meta_xdr: "DDDD",
    fee_account: row(index).source_account, max_fee: "100", signatures: ["s"], preconditions: {}, memo_type: "none",
    _links: { self: { href: "x" } }, ...extra,
  });
  const self = `${ORION_ORIGIN}${path}`, next = `${ORION_ORIGIN}${path}&cursor=${token(ledger, 1)}`;
  const wire = {
    _links: { self: { href: self }, next: { href: next }, prev: { href: self } },
    _embedded: { records: [full(2, { memo_type: "text", memo: "  spaced é ", memo_bytes: "AA==" }), full(1)] },
    has_more: true, coverage: { complete: false, missing_ranges: [{ from: 5, through: 9 }], valid_through: 4294967295 }, extra: "dropped",
  };
  const text = transactionRowPage(parseTransactionCollectionPage(wire, path));
  assert.equal(typeof text, "string");
  const reduced = JSON.parse(text!);
  assert.deepEqual(reduced, {
    _links: { self: { href: self }, next: { href: next } },
    _embedded: { records: [
      { id: row(2).hash, paging_token: row(2).paging_token, hash: row(2).hash, ledger, successful: false, source_account: row(2).source_account,
        fee_charged: "9007199254740993", operation_count: 1, created_at: "2026-11-29T12:00:00Z", memo_type: "text", memo: "  spaced é " },
      { id: row(1).hash, paging_token: row(1).paging_token, hash: row(1).hash, ledger, successful: false, source_account: row(1).source_account,
        fee_charged: "9007199254740993", operation_count: 1, created_at: "2026-11-29T12:00:00Z", memo_type: "none" },
    ] },
    has_more: true, coverage: wire.coverage,
  });
  // The page its readers receive passes the check the page Orion sent passed.
  assert.deepEqual(parseTransactionCollectionPage(reduced, path)._embedded.records, reduced._embedded.records);
});

test("a row page omits what the source omitted and adds nothing", () => {
  const bare = parseTransactionCollectionPage(page([row(1)]), path);
  assert.deepEqual(JSON.parse(transactionRowPage(bare)!), {
    _links: {}, _embedded: { records: [{ ...row(1), id: row(1).hash }] }, has_more: false,
  });
  assert.deepEqual(JSON.parse(transactionRowPage(parseTransactionCollectionPage({ _embedded: { records: [] } }, path))!), {
    _links: {}, _embedded: { records: [] },
  });
});

test("a page with an integer JSON cannot carry exactly is not written again", () => {
  // 2^53 + 2 is read as itself; 2^53 + 1 has already been rounded to an integer no reader can trust.
  for (const [coverage, written] of [
    [{ valid_through: 4294967295 }, true], [{ ratio: 0.25, note: "9007199254740993" }, true], [null, true],
    [{ valid_through: 2 ** 53 }, false], [{ ranges: [{ through: 2 ** 60 }] }, false], [[1, [2, 1e21]], false],
  ] as const) {
    const parsed = parseTransactionCollectionPage({ ...page([row(1)]), coverage }, path);
    assert.equal(typeof transactionRowPage(parsed) === "string", written, JSON.stringify(coverage));
  }
});
