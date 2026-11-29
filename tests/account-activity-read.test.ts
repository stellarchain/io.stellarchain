import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { activityOperationsPath } from "../src/lib/account-activity";
import {
  accountActivityOperationsRequest,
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
