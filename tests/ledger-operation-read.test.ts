import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ledgerOperationRequest,
  parseLedgerOperationPage,
  validateLedgerOperationContinuation,
} from "../src/lib/ledger-operation-read";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const ledger = 65361580;
const path = `/ledgers/${ledger}/operations?limit=50&order=desc&include_failed=true`;
const opaque = "legacy + cursor";
const at = (cursor: string) => `${path}&cursor=${encodeURIComponent(cursor)}`;

function operation(owner = ledger, order = 3) {
  const id = ((BigInt(owner) << BigInt(32)) + (BigInt(order) << BigInt(12)) + BigInt(1)).toString();
  return {
    id, paging_token: id, type: "bump_sequence", bump_to: "100001",
    source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
    transaction_hash: "a".repeat(64), created_at: "2026-11-07T23:25:42Z",
  };
}

const first = operation(), second = operation(ledger, 2), foreign = operation(ledger - 1, 1);
const collection = (records: unknown[], more = false, links = {}) => ({ _embedded: { records }, has_more: more, _links: links });

const invalid = /ledger operation page could not be verified/;

test("matches only the canonical ledger operation read", () => {
  assert.deepEqual(ledgerOperationRequest(new URL(path, ORION_ORIGIN)), { ledger, cursor: null });
  assert.deepEqual(ledgerOperationRequest(new URL(at(opaque), ORION_ORIGIN)), { ledger, cursor: opaque });
  for (const other of [path.replace("include_failed=true", "include_failed=false"), path.replace("limit=50", "limit=200"),
    path.replace("order=desc", "order=asc"), path.replace(`/ledgers/${ledger}`, "/accounts/owner"), path + "&extra=1", path + "&cursor=", path + "#fragment"]) {
    assert.equal(ledgerOperationRequest(new URL(other, ORION_ORIGIN)), null, other);
  }
});

test("verifies scope, identity and order without spending opaque paging tokens as ordinals", () => {
  const legacy = { ...second, paging_token: opaque, transaction_successful: false };
  const page = parseLedgerOperationPage(collection([first, legacy], true, {
    self: { href: new URL(path, ORION_ORIGIN).toString() }, next: { href: at(opaque) },
  }), path);
  assert.deepEqual(page._embedded.records, [first, legacy]);
  assert.equal(page.has_more, true);
  assert.equal(page._links.next?.href, at(opaque));
  assert.doesNotThrow(() => parseLedgerOperationPage(collection([{ ...second, paging_token: undefined }]), at(first.id)));
  assert.doesNotThrow(() => parseLedgerOperationPage(collection([{ ...second, id: "17", paging_token: opaque, ledger }]), path));
  assert.doesNotThrow(() => parseLedgerOperationPage(collection([]), path));
  for (const rows of [[first, foreign], [second, first], [first, { ...first, paging_token: opaque }],
    [first, { ...second, paging_token: first.id }], [{ ...first, paging_token: foreign.id }],
    [{ ...first, ledger: ledger - 1 }], [{ ...first, ledger_sequence: ledger - 1 }],
    [{ ...first, id: "17", paging_token: opaque }], [{ ...first, transaction_successful: null }]]) {
    assert.throws(() => parseLedgerOperationPage(collection(rows), path), invalid);
  }
  assert.throws(() => parseLedgerOperationPage(collection([second]), at(foreign.id)), invalid);
  assert.throws(() => parseLedgerOperationPage(collection([first]), at(second.id)), invalid);
  assert.throws(() => parseLedgerOperationPage(collection([], true), path), invalid);
});

test("checks declared cursors and scope before accepting the page", () => {
  for (const links of [
    { self: { href: at(second.id) } }, { self: { href: path.replace(String(ledger), String(ledger - 1)) } },
    { next: { href: at(second.id) } }, { next: { href: new URL(at(first.id), "https://example.com").toString() } },
  ]) {
    assert.throws(() => parseLedgerOperationPage(collection([first], true, links), path), invalid);
  }
  assert.doesNotThrow(() => parseLedgerOperationPage(collection([first], false, { next: { href: at(first.id) } }), path));
});

test("rejects overlap across opaque continuation windows", () => {
  const current = [first, { ...second, paging_token: opaque }];
  const third = operation(ledger, 1);
  assert.doesNotThrow(() => validateLedgerOperationContinuation(current, [third]));
  assert.throws(() => validateLedgerOperationContinuation(current, [{ ...second, paging_token: "different" }]), /repeated an operation/);
  assert.throws(() => validateLedgerOperationContinuation(current, [{ ...third, paging_token: first.id }]), /repeated an operation/);
  assert.throws(() => validateLedgerOperationContinuation(current, [operation(ledger, 4)]), /out of order/);
});
