import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { activityOperationsPath } from "../src/lib/account-activity";
import {
  accountActivityHeadCoverage,
  accountActivityOperationsRequest,
  accountActivityReportsGaps,
  isAccountActivityAnnouncement,
  isAccountStatementOperationsRequest,
  parseAccountActivityPage,
} from "../src/lib/account-activity-read";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const unrelated = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const head = activityOperationsPath(account);
const cursor = "older + exact";
const row = { id: "280725848514895873", type: "payment", source_account: sender, from: sender, to: account };
const page = (...records: unknown[]) => ({ _embedded: { records }, has_more: false });

const badOwner = /operations outside this account/;

test("the account activity request admits only the selected query and exact boundaries", () => {
  const parse = (path: string) => accountActivityOperationsRequest(new URL(path, ORION_ORIGIN));
  assert.deepEqual(parse(head), { account, cursor: null, from: null, to: null, throughLedger: null });
  const dated = activityOperationsPath(account, cursor, "2026-11-07", "65361580");
  assert.deepEqual(parse(dated), { account, cursor, from: "2026-11-07", to: "2026-11-08", throughLedger: "65361580" });
  const statement = (path: string) => isAccountStatementOperationsRequest(new URL(path, ORION_ORIGIN));
  assert.equal(statement(head + "&join=transactions"), true);
  assert.equal(statement(head + "&join=transactions&cursor=older"), true);
  assert.equal(statement(dated + "&join=transactions"), false);
  assert.equal(statement(head), false);
  for (const path of [head + "&join=transactions", head + "&through_ledger=1", head + "&cursor=", head + "&order=desc",
    dated.replace("2026-11-08", "2026-11-09"), dated.replace("2026-11-07", "2026-02-29"),
    dated.replace("through_ledger=65361580", "through_ledger=0"), head.replace("limit=200", "limit=50"),
    head + "#fragment", `https://example.invalid${head}`]) {
    assert.equal(parse(path), null, path);
  }
});

test("activity admits certified classic roles and preserves nonclassic or sparse metadata", () => {
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(account), Buffer.alloc(8, 1)]));
  const wire = page(
    { ...row, id: "8", to: muxed, source_account: undefined, transaction_successful: false },
    { ...row, id: "7", to: unrelated, sponsor: account },
    { ...row, id: "6", type: "create_account", from: undefined, to: undefined, funder: sender, account },
    { ...row, id: "5", type: "account_merge", from: undefined, to: undefined, account: sender, into: account },
    { ...row, id: "4", type: "invoke_host_function", to: unrelated },
    { ...row, id: "3", type: "create_claimable_balance", to: unrelated, claimants: [{ destination: account }] },
    { ...row, id: "2", type: "manage_data", source_account: muxed },
    { ...row, id: "1", type: "manage_data", source_account: unrelated, sponsor: account },
  );
  assert.equal(parseAccountActivityPage(wire, head), wire);
  assert.equal(parseAccountActivityPage(wire, activityOperationsPath(account, cursor)), wire);
  assert.throws(() => parseAccountActivityPage(page(row, { ...row, id: "1", to: unrelated }), head), badOwner);
  assert.throws(() => parseAccountActivityPage(page({ ...row, to_muxed: muxed, to: unrelated }), head), badOwner);
  assert.throws(() => parseAccountActivityPage(page({ ...row, type: "manage_data", source_account: unrelated }), head), badOwner);
  assert.throws(() => parseAccountActivityPage(page({ ...row, type: "manage_data", source_account: unrelated, source_account_muxed: muxed }), head), badOwner);
  assert.throws(() => parseAccountActivityPage(page({ id: "control" }), head), /invalid account operations/);
});

test("the SDK announcement callback stages supported records and ignores foreign classic or malformed records", () => {
  assert.equal(isAccountActivityAnnouncement(row, account), true);
  assert.equal(isAccountActivityAnnouncement({ ...row, type: "change_trust", to: unrelated }, account), true);
  assert.equal(isAccountActivityAnnouncement({ ...row, to: unrelated }, account), false);
  assert.equal(isAccountActivityAnnouncement({ ...row, type: "manage_data" }, account), false);
  assert.equal(isAccountActivityAnnouncement({ ...row, type: "manage_data", sponsor: account }, account), true);
  assert.equal(isAccountActivityAnnouncement({ ...row, id: "control-record" }, account), false);
  assert.equal(isAccountActivityAnnouncement({ ...row, id: "0" + row.id }, account), false);
  assert.equal(isAccountActivityAnnouncement({ id: row.id }, account), false);
  assert.equal(isAccountActivityAnnouncement(null, account), false);
});

function witnessedRow(ledger: number, order: number, created_at?: string) {
  const id = ((BigInt(ledger) << BigInt(32)) + (BigInt(order) << BigInt(12)) + BigInt(1)).toString();
  return { ...row, id, paging_token: id, created_at };
}

const cannotVerify = /invalid account operations/;
const snapshot = "65361580";
const day = "2026-11-07";
const when = day + "T01:10:00.0000002Z";
const dayHead = activityOperationsPath(account, "", day, snapshot);
const own = witnessedRow(Number(snapshot), 3, when);

test("the live Activity head rejects a complete ledger ceiling below a witnessed operation", () => {
  const coverage = { complete: true, minimum_ledger: 3, valid_through: Number(snapshot) - 1 };
  assert.throws(() => parseAccountActivityPage({ ...page(own), coverage }, head), cannotVerify);
  assert.doesNotThrow(() => parseAccountActivityPage({ ...page(own), coverage: { ...coverage, complete: false } }, head));
  assert.doesNotThrow(() => parseAccountActivityPage({ ...page(own), coverage }, activityOperationsPath(account, cursor)));
});

test("an Activity watermark needs a complete range and agreeing metadata", () => {
  const coverage = { complete: true, minimum_ledger: 3, valid_through: Number(snapshot) };
  const wire = { ...page(own), coverage };
  assert.deepEqual(accountActivityHeadCoverage(parseAccountActivityPage(wire, head)), { from: 3, through: Number(snapshot) });
  assert.throws(() => parseAccountActivityPage({ ...wire, _embedded: { records: [own], coverage: { ...coverage, valid_through: Number(snapshot) + 1 } } }, head), cannotVerify);
  const partial = parseAccountActivityPage({ ...wire, _embedded: { records: [own], coverage: { complete: false } } }, head);
  assert.equal(accountActivityHeadCoverage(partial), undefined);
  assert.equal(accountActivityReportsGaps(partial), true);
});

const continuing = (...records: unknown[]) => ({ _embedded: { records }, has_more: true });
const href = (path: string) => ({ href: path });

test("active activity links must keep the requested scope and the exact returned cursor", () => {
  const tail = { ...own, paging_token: cursor };
  const next = activityOperationsPath(account, cursor, day, snapshot);
  const source = { ...continuing(tail), _links: { self: href(dayHead + "&cursor="), next: href(next) } };
  assert.equal(parseAccountActivityPage(source, dayHead), source);
  for (const link of [next.replace(account, unrelated), next.replace("65361580", "65361579"),
    next.replace("2026-11-07", "2026-11-08").replace("to=2026-11-08", "to=2026-11-09"),
    activityOperationsPath(account, "older"), `https://example.invalid${next}`, next.replace("limit=200", "limit=50"),
    activityOperationsPath(account, "another", day, snapshot)]) {
    assert.throws(() => parseAccountActivityPage({ ...source, _links: { ...source._links, next: href(link) } }, dayHead), cannotVerify, link);
  }
  assert.throws(() => parseAccountActivityPage({ ...source, _links: { ...source._links, self: href(next) } }, dayHead), cannotVerify);
  assert.equal(parseAccountActivityPage({ ...source, has_more: false, _links: { next: href("unused") } }, dayHead).has_more, false);
});

test("dated activity admits UTC offsets and rejects a different day or a later witnessed ledger", () => {
  const utc = { ...own, created_at: "2026-11-06T23:10:00-02:00" };
  const valid = page(utc);
  assert.equal(parseAccountActivityPage(valid, dayHead), valid);
  assert.equal(parseAccountActivityPage(page({ ...utc, id: "9", paging_token: cursor }), dayHead)._embedded.records.length, 1);
  for (const record of [
    { ...own, created_at: "2026-11-07T23:20:00-01:00" },
    { ...own, created_at: "2026-11-07T01:61:00Z" }, { ...own, created_at: undefined },
    witnessedRow(Number(snapshot) + 1, 1, when),
  ]) assert.throws(() => parseAccountActivityPage(page(record), dayHead), cannotVerify);
});

test("activity verifies descending witnessed ids, timestamps and request cursors independently", () => {
  const tail = witnessedRow(Number(snapshot), 2, day + "T01:10:00.0000001Z");
  assert.doesNotThrow(() => parseAccountActivityPage(page({ ...own, paging_token: cursor }, { ...row, id: "2" }, tail), head));
  assert.doesNotThrow(() => parseAccountActivityPage(page({ ...tail, paging_token: cursor }), activityOperationsPath(account, own.id)));
  for (const records of [[tail, own], [own, { ...row, id: "2" }, { ...tail, created_at: when.replace("0000002", "0000003") }],
    [{ ...tail, paging_token: own.id }], [{ ...tail, paging_token: "" }]]) {
    assert.throws(() => parseAccountActivityPage(page(...records), head), cannotVerify);
  }
  assert.throws(() => parseAccountActivityPage(page({ ...own, paging_token: cursor }), activityOperationsPath(account, tail.id)), cannotVerify);
  assert.throws(() => parseAccountActivityPage(page({ ...tail, paging_token: cursor }), activityOperationsPath(account, cursor)), cannotVerify);
});

test("activity verifies duplicated date and continuation metadata and preserves exact nested continuation", () => {
  const tail = { ...own, paging_token: cursor };
  const coverage = { from: day, to: "2026-11-08", through_ledger: Number(snapshot), include_failed: true, latest_ledger: Number(snapshot) + 1 };
  const metadata = { through_ledger: Number(snapshot), next_cursor: cursor, coverage, has_more: true };
  const wire = { ...metadata, _embedded: { ...metadata, records: [tail] } };
  assert.equal(parseAccountActivityPage(wire, dayHead), wire);
  assert.equal(parseAccountActivityPage({ _embedded: wire._embedded }, dayHead).has_more, true);
  assert.equal(parseAccountActivityPage({ _embedded: { records: [tail], next_cursor: cursor } }, dayHead).has_more, true);
  for (const response of [
    { ...wire, next_cursor: "different" }, { ...wire, _embedded: { ...wire._embedded, next_cursor: "different" } },
    { ...wire, through_ledger: Number(snapshot) + 1 }, { ...wire, _embedded: { ...wire._embedded, through_ledger: Number(snapshot) + 1 } },
    { ...wire, coverage: { ...coverage, from: "2026-11-08" } },
    { ...wire, _embedded: { ...wire._embedded, coverage: { ...coverage, include_failed: false } } },
    { ...wire, has_more: false },
  ]) assert.throws(() => parseAccountActivityPage(response, dayHead), cannotVerify);
});

test("an unpinned dated page validates its reported ledger without pinning its continuation", () => {
  const unpinned = activityOperationsPath(account, "", day);
  const tail = { ...own, paging_token: cursor };
  const coverage = { through_ledger: Number(snapshot), from: day, to: "2026-11-08" };
  const metadata = { through_ledger: Number(snapshot), has_more: true, coverage };
  const wire = {
    ...metadata,
    _embedded: { ...metadata, records: [tail] },
    _links: { next: href(activityOperationsPath(account, cursor, day)) },
  };
  assert.equal(parseAccountActivityPage(wire, unpinned), wire);
  for (const response of [
    { ...wire, _embedded: { ...wire._embedded, through_ledger: Number(snapshot) + 1 } },
    { ...wire, coverage: { ...coverage, through_ledger: Number(snapshot) + 1 } },
    { ...wire, through_ledger: "" },
    { ...wire, _embedded: { ...wire._embedded, records: [{ ...witnessedRow(Number(snapshot) + 1, 1, when), paging_token: cursor }] } },
  ]) assert.throws(() => parseAccountActivityPage(response, unpinned), cannotVerify);
});
