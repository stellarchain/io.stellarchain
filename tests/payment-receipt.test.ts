import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { paymentReceipt } from "../src/lib/payment-receipt";

import { amount, contract, hash, issuer, ledger, muxed, muxedId, operation, operationId, recipient, source, payer, at, tx } from "./fixtures/payment-receipt";

test("a receipt binds the recorded operation and ledger, preserves an exact muxed recipient and uses the outer fee source", () => {
  const receipt = paymentReceipt(operation, tx)!;
  assert.equal(receipt.ledger, ledger);
  assert.equal(receipt.transactionHash, hash);
  assert.equal(receipt.position, 1);
  assert.equal(receipt.status, "committed");
  assert.deepEqual(receipt.fee, { chargedStroops: "100", account: payer, evidence: "envelope" });
  assert.deepEqual(receipt.memo, { type: "id", value: muxedId });
  assert.deepEqual(receipt.movements, [{ kind: "payment", from: source, to: muxed, amount, asset: `USDZ:${issuer}` }]);
  assert.deepEqual(receipt.attempted, []);
});

test("a receipt rejects the wrong transaction position, a conflicting outcome and a different precise ledger time", () => {
  for (const change of [{ id: (BigInt(operationId) + BigInt(4096)).toString() }, { transaction_successful: false }, { created_at: at.replace("112233", "112234") }]) {
    assert.equal(paymentReceipt({ ...operation, ...change }, tx), null);
  }
  assert.equal(paymentReceipt(operation, { ...tx, ledger: ledger + 1 }), null);
  assert.equal(paymentReceipt(operation, undefined), null);
});

test("a failed classic payment retains the attempt and fee separately, and a mismatched recipient supplies no movement", () => {
  const receipt = paymentReceipt({ ...operation, transaction_successful: false }, { ...tx, successful: false })!;
  assert.equal(receipt.status, "failed");
  assert.deepEqual(receipt.movements, []);
  assert.deepEqual(receipt.attempted, [{ kind: "payment", from: source, to: muxed, amount, asset: `USDZ:${issuer}` }]);
  assert.equal(receipt.fee.chargedStroops, "100");
  assert.deepEqual(paymentReceipt({ ...operation, to: source }, tx)?.movements, []);
});

test("a provider-reported Soroban transfer preserves the exact W destination on the corresponding balance change", () => {
  const row = { ...operation, type: "invoke_host_function", asset_balance_changes: [
    { type: "transfer", from: source, to: contract, destination_muxed_id: muxedId, amount: "0.0000001", asset_type: "native" },
    { type: "mint", to: contract, destination_muxed_id: "0", amount: "2.0000000", asset_type: "native" },
    { type: "transfer", from: source, to: contract, destination_muxed_id: "00", amount, asset_type: "native" },
  ] };
  const noEnvelope = { ...tx, envelope_xdr: undefined };
  const receipt = paymentReceipt(row, noEnvelope)!;
  assert.deepEqual(receipt.movements, [
    { kind: "transfer", from: source, to: encodeMuxedContractAddress(contract, muxedId), amount: "0.0000001", asset: "XLM" },
    { kind: "mint", from: null, to: encodeMuxedContractAddress(contract, "0"), amount: "2.0000000", asset: "XLM" },
  ]);
  assert.equal(receipt.movementCoverage, "partial");
  assert.deepEqual(paymentReceipt({ ...row, transaction_successful: false }, { ...noEnvelope, successful: false })?.attempted, []);
});

test("contradictory reported fee payer and memo do not become verified fields", () => {
  const receipt = paymentReceipt(operation, { ...tx, fee_account: source, memo: "1" })!;
  assert.equal(receipt.fee.account, null);
  assert.equal(receipt.memo, null);
});

test("a signed classic payment cannot be replaced by a different reported destination, asset or amount", () => {
  for (const change of [
    { to: recipient, to_muxed: undefined, to_muxed_id: undefined },
    { amount: "1.0000000" },
    { asset_issuer: recipient },
  ]) {
    const receipt = paymentReceipt({ ...operation, ...change }, tx)!;
    assert.equal(receipt.movementCoverage, "unavailable");
    assert.deepEqual(receipt.movements, []);
  }
});
