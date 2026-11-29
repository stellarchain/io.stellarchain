import assert from "node:assert/strict";
import test from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { accountPaymentsPath, accountPaymentsRequest, parseAccountPaymentsPage } from "../src/lib/account-payment-read";

const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const recipient = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const muxedOwner = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(owner), Buffer.alloc(8, 1)]));
const base = { id: "1", type: "payment", source_account: sender, from: sender, to: recipient };
const path = accountPaymentsPath(owner);
const page = (record: unknown) => ({ _embedded: { records: [record] }, has_more: false });

test("canonical Payments matching excludes statement and Flow requests", () => {
  const match = (path: string) => accountPaymentsRequest(new URL(path, "https://pubnet.stellarchain.io"));
  assert.deepEqual(match(path), { owner, cursor: null });
  assert.deepEqual(match(accountPaymentsPath(owner, "opaque / + next")), { owner, cursor: "opaque / + next" });
  assert.equal(match(path.replace("limit=50", "limit=200")), null);
  assert.equal(match(path + "&join=transactions"), null);
  assert.equal(match(path + "&order=desc"), null);
});

test("classic membership uses named operation roles and consistent muxed aliases", () => {
  assert.throws(() => parseAccountPaymentsPage(page(base), path), /outside this account/);
  const read = (row: unknown) => parseAccountPaymentsPage(page(row), path)._embedded.records[0].paymentParties;
  assert.deepEqual(read({ ...base, to: owner, to_muxed: muxedOwner }), { sender, recipient: owner, sponsor: undefined });
  assert.deepEqual(read({ ...base, to: muxedOwner }), { sender, recipient: owner, sponsor: undefined });
  assert.deepEqual(read({ ...base, type: "create_account", funder: sender, account: recipient, sponsor: owner }),
    { sender, recipient, sponsor: owner });
  assert.deepEqual(read({ ...base, type: "account_merge", account: sender, into: owner }), { sender, recipient: owner, sponsor: undefined });
  assert.deepEqual(read({ ...base, type: "path_payment_strict_receive", to: owner }), { sender, recipient: owner, sponsor: undefined });
  for (const row of [
    { ...base, to_muxed: muxedOwner },
    { ...base, from: owner },
    { ...base, type: "create_account", funder: recipient, account: owner },
  ]) assert.throws(() => read(row), /outside this account/);
});

test("a nonclassic row can carry the exact cursor without asserting classic roles", () => {
  const row = { id: "2", paging_token: "opaque / + tail", type: "invoke_host_function", source_account: sender };
  const coverage = { complete: false, truncated: true };
  const result = parseAccountPaymentsPage({ ...page(row), has_more: true, coverage }, path);
  assert.equal(result.has_more, true);
  assert.deepEqual(result._embedded.records, [{ ...row, paymentParties: null }]);
  assert.equal(Object.getOwnPropertyDescriptor(result, "coverage")?.value, coverage);
});
