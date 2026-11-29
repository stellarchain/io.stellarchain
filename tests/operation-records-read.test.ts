import assert from "node:assert/strict";
import { test } from "node:test";
import { nextRecordPath } from "../src/lib/infinite-records";
import {
  operationRecordLedger, operationRecordsPath, operationRecordsRequest, parseOperationRecordPage,
  validateOperationRecordContinuation, validateOperationRecordRefresh,
} from "../src/lib/operation-records-read";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const ledger = 65737262;
const first = String((BigInt(ledger) << BigInt(32)) + BigInt(8194));
const second = String(BigInt(first) - BigInt(1));
const third = String(BigInt(first) - BigInt(4096));
const row = (id: string, paging_token = id) => ({
  id, paging_token, type: "manage_buy_offer", created_at: "2026-11-29T12:00:00Z",
  source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  transaction_hash: "a".repeat(64), transaction_successful: true, price_r: { n: 75799470, d: 2147483647 },
});
const records = operationRecordsPath(true), archive = operationRecordsPath(false);
const source = (path: string) => new URL(path, ORION_ORIGIN);
const parse = (body: unknown, path = records) => parseOperationRecordPage(body, source(path));
const page = (...rows: unknown[]) => ({ _embedded: { records: rows } });
const invalid = /operation page could not be verified/;

test("the standalone reader matches the two views and binds supplied links to their scope", () => {
  assert.deepEqual(operationRecordsRequest(source(records)), { cursor: null, includeFailed: true });
  assert.deepEqual(operationRecordsRequest(source(archive + "&cursor=")), { cursor: null, includeFailed: false });
  for (const other of [records + "&join=transactions", records.replace("50", "60"), records + "&order=desc",
    "/ledgers/3" + records, records + "#fragment", records.replace("true", "false")]) {
    assert.equal(operationRecordsRequest(source(other)), null, other);
  }
  const next = records + "&cursor=" + second;
  const checked = { ...page(row(first), row(second)), _links: { self: { href: records + "&cursor=" }, next: { href: next } } };
  assert.equal(parse(checked), checked);
  for (const href of [archive + "&cursor=" + second, records + "&cursor=" + first, "https://example.invalid" + next,
    next.replace("desc", "asc"), next.replace("/operations", "/accounts/foreign/operations")]) {
    assert.throws(() => parse({ ...checked, _links: { next: { href } } }), invalid, href);
  }
  assert.throws(() => parse(checked, archive), invalid);
  assert.throws(() => parse(page({ ...row(first), transaction_successful: false }), archive), invalid);
  assert.doesNotThrow(() => parse(page({ ...row(first), transaction_successful: false }), records));
});

test("exact operation identities, timestamps and reported ledgers must agree", () => {
  assert.equal(operationRecordLedger(row(first)), ledger);
  assert.doesNotThrow(() => parse(page({ ...row(first), ledger: String(ledger), ledger_sequence: ledger, ledger_attr: ledger })));
  for (const rows of [[row(first, second)], [row(first), row("0" + first)], [row(second), row(first)],
    [null], [{ ...row(first), ledger_attr: ledger + 1 }], [{ ...row(first), id: Number(first) }],
    [row(first), { ...row(second), created_at: "2026-11-29T12:00:00.0000001Z" }],
    [row(first, "one cursor"), row(second, "one cursor")]]) {
    assert.throws(() => parse(page(...rows)), invalid);
  }
  assert.throws(() => parse(page(row(first)), operationRecordsPath(true, first)), invalid);
});

test("the retained window validates a legacy opaque continuation without rewriting it", () => {
  const older = "older + exact /", prior = "previous + exact /";
  const before = { _embedded: { records: [row(first, prior), row(second, older)], has_more: true, next_cursor: older } };
  const head = parse(before);
  const path = nextRecordPath(records, head)!;
  assert.equal(source(path).searchParams.get("cursor"), older);
  assert.throws(() => validateOperationRecordContinuation(head, parse(page(row(second, "foreign alias")), path)), invalid);
  assert.throws(() => validateOperationRecordContinuation(head, parse(page(row(third, prior)), path)), invalid);
  assert.doesNotThrow(() => validateOperationRecordContinuation(head, parse(page(row(third)), path)));
  assert.equal(head._embedded.records[0], before._embedded.records[0]);
});

test("the next page cannot claim a later exact close than the loaded tail", () => {
  const older = "older + exact /";
  const head = parse({ ...page(row(second, older)), has_more: true });
  const next = parse(page({ ...row(third), created_at: "2026-11-29T12:00:00.0000001Z" }), operationRecordsPath(true, older));
  assert.throws(() => validateOperationRecordContinuation(head, next), invalid);
});

test("an operation's item link and repeated parent agree with its existing identity", () => {
  const operation = row(first), secondHash = "b".repeat(64);
  const linked = { ...operation, _links: { transaction: { href: `/transactions/${operation.transaction_hash}` } } };
  const previous = parse(page(linked));
  assert.throws(() => parse(page({ ...linked, transaction_hash: secondHash })), invalid);
  const restored = parse(page({ ...operation, paging_token: "the same operation's new opaque cursor" }));
  assert.doesNotThrow(() => validateOperationRecordRefresh(previous, restored));
  const foreign = parse(page({ ...operation, transaction_hash: secondHash,
    _links: { transaction: { href: `/transactions/${secondHash}` } } }));
  assert.throws(() => validateOperationRecordRefresh(previous, foreign), /contradicts a loaded operation/);
});

test("empty terminal responses preserve partial coverage and ignore inactive links", () => {
  const terminal = { ...page(), has_more: false, coverage: { complete: false, degraded_archive: true },
    _links: { prev: { href: archive.replace("desc", "asc") } } };
  assert.equal(parse(terminal, archive), terminal);
  assert.throws(() => parse({ ...terminal, has_more: true }, archive), invalid);
  assert.throws(() => parse({ ...terminal, _embedded: { records: [], has_more: true } }, archive), invalid);
  assert.equal(nextRecordPath(records, parse({ ...page(row(first)), has_more: false, _links: { next: { href: "irrelevant" } } })), null);
});
