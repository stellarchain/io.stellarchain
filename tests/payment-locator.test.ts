import assert from "node:assert/strict";
import { test } from "node:test";
import { locateAccountPayments, paymentLocatorFilter } from "../src/lib/payment-locator";

const account = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const otherIssuer = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const hash = "a".repeat(64), closed = "2026-11-29T13:20:00Z", ledger = 65_000_000;
const transactionToken = BigInt(ledger) * BigInt(4294967296) + BigInt(4096);
const id = String(transactionToken + BigInt(1));
const raw = {
  id, paging_token: id, type: "payment", source_account: account, transaction_hash: hash,
  created_at: closed, transaction_successful: true, from: account, to: issuer,
  amount: "1.0000001", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer,
  transaction: { hash, successful: true, ledger, created_at: closed, source_account: account, operation_count: 1,
    paging_token: String(transactionToken), fee_charged: "100", memo_type: "text", memo: "Invoice 018 " },
};
const filter = { account, counterparty: issuer, asset: `USDC:${issuer}`, memoType: "text" as const, memo: "Invoice 018 " };

test("an exact issuer, counterparty and typed memo match links to its witnessed operation receipt", async () => {
  const query = paymentLocatorFilter(filter);
  assert.ok(typeof query !== "string");
  const result = await locateAccountPayments([
    raw, { ...raw, asset_issuer: otherIssuer }, { ...raw, to: otherIssuer },
    { ...raw, transaction: { ...raw.transaction, memo: "Invoice 018" } },
    { ...raw, transaction: { ...raw.transaction, hash: "b".repeat(64) } },
    { ...raw, transaction: { ...raw.transaction, memo: undefined } },
    { ...raw, sponsor: account, from: issuer, to: otherIssuer, source_account: issuer },
  ], query);
  assert.equal(result.matches, 1);
  assert.equal(result.unavailable, 2);
  assert.deepEqual(result.rows.map(row => [row.amount, row.asset, row.memoSource, row.href]), [
    ["1.0000001", `USDC:${issuer}`, "Orion", `/operations/${id}?tab=receipt&receipt_for=${hash}`],
  ]);
});

test("locator validates exact identifiers and compares memo IDs without number coercion", async () => {
  for (const input of [{ account: "Gabc" }, { counterparty: issuer.toLowerCase() }, { asset: "USDC" },
    { memoType: "id" as const, memo: "18446744073709551616" }, { memo: "🛰️".repeat(5) }])
    assert.equal(typeof paymentLocatorFilter({ ...filter, ...input }), "string");
  const query = paymentLocatorFilter({ ...filter, memoType: "id", memo: "18446744073709551615" });
  assert.ok(typeof query !== "string");
  const withId = (memo: string) => ({ ...raw, transaction: { ...raw.transaction, memo_type: "id", memo } });
  assert.equal((await locateAccountPayments([withId("18446744073709551614"), withId("18446744073709551615")], query)).matches, 1);
});
