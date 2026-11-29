import { strict as assert } from "node:assert";
import { test } from "node:test";
import { globalTransferPath, matchGlobalPayment, parseGlobalPaymentPage, validateGlobalTransferPage } from "../src/lib/global-transfer-records";

const id = "282197038023131138", prior = "282197038023131137";
const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const record = {
  id, paging_token: id, source_account: account, transaction_hash: "a".repeat(64),
  type: "payment", amount: "134.1896514", asset_type: "credit_alphanum4", asset_code: "BLND", asset_issuer: account,
  transaction_successful: true, created_at: "2026-11-27T19:11:07Z",
};
const previous = { ...record, id: prior, paging_token: prior };
const paymentsPath = "/payments?limit=50&order=desc";

test("global page links preserve operation and effect cursors as exact strings", () => {
  assert.equal(globalTransferPath("payments", id), `${paymentsPath}&cursor=${id}`);
  assert.equal(globalTransferPath("effects", "0" + id + "-0000000010"), `/effects?limit=50&order=desc&cursor=${id}-10`);
  assert.equal(globalTransferPath("payments", "9223372036854775807"), `${paymentsPath}&cursor=9223372036854775807`);
  assert.equal(globalTransferPath("payments", "9223372036854775808"), null);
  assert.equal(globalTransferPath("effects", `${id}-0`), null);
});

test("payment cursors require canonical signed operation TOIDs", () => {
  for (const operation of ["4294967297", "4294967296000001", "42949672960000001", id, "9223372036854775807"]) {
    assert.equal(globalTransferPath("payments", operation), `${paymentsPath}&cursor=${operation}`);
  }
  for (const invalid of ["0" + id, "4294967295", "4294967296", "9223372036854775809", "09223372036854775807", "18446744073709551615"]) {
    assert.equal(globalTransferPath("payments", invalid), null, invalid);
  }
});
test("payment pages retain raw values and reject invalid ordering or an inconsistent next cursor", () => {
  const page = { _embedded: { records: [record, previous] }, coverage: { complete: false }, has_more: true, _links: { next: { href: `${paymentsPath}&cursor=${prior}` } } };
  const parsed = parseGlobalPaymentPage(page, paymentsPath);
  assert.deepEqual(parsed, page);
  assert.throws(() => parseGlobalPaymentPage(page, `${paymentsPath}&cursor=${id}`), /inconsistent payments page/);
  assert.throws(() => parseGlobalPaymentPage({ ...page, _embedded: { records: [previous, record] } }, paymentsPath), /inconsistent payments page/);
  assert.throws(() => parseGlobalPaymentPage({ ...page, _links: { next: { href: `${paymentsPath}&cursor=${id}` } } }, paymentsPath), /inconsistent payments page/);
  assert.throws(() => parseGlobalPaymentPage({ _embedded: { records: [{ ...record, id: Number(id) }] } }, paymentsPath), /invalid payments/);
});

test("descending effects compare numeric sequence components without losing precision", () => {
  const path = `/effects?limit=50&order=desc&cursor=${id}-10`;
  const rows = [ { paging_token: `${id}-9` }, { paging_token: `${prior}-20` } ];
  assert.deepEqual(validateGlobalTransferPage({ _embedded: { records: rows } }, path, "effects")._embedded.records, rows);
  assert.throws(() => validateGlobalTransferPage({ _embedded: { records: [{ paging_token: `${id}-10` }] } }, path, "effects"), /inconsistent effects page/);
});

test("Soroban operations match a transfer recipient only when Orion reports a successful transfer", () => {
  const host = { ...record, type: "invoke_host_function", function: "invoke_contract", asset_code: undefined, asset_issuer: undefined };
  assert.equal(matchGlobalPayment(host, "", "payment"), false);
  assert.equal(matchGlobalPayment(host, "", "soroban"), true);
  assert.equal(matchGlobalPayment(host, recipient, "soroban"), false);
  const evidence = { ...host, asset_balance_changes: [{ type: "transfer", from: account, to: recipient, asset_type: "native", amount: "0.0000001" }] };
  assert.equal(matchGlobalPayment(evidence, recipient, "soroban"), true);
  assert.equal(matchGlobalPayment({ ...evidence, transaction_successful: false }, recipient, "soroban"), false);
});
