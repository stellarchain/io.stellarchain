import { test } from "node:test";
import assert from "node:assert/strict";
import * as model from "../src/lib/entity-breakdown";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";

const op: EvidenceOperation = { id: "1", type: "payment", source_account: "sender", from: "sender", to: "recipient", amount: "9007199254740993.0000001", asset_type: "native", transaction_hash: "tx", transaction_successful: true };
test("account row perspectives retain exact payment amounts and distinguish sender from recipient", () => {
  assert.equal(typeof model.accountOperationPresentation, "function");
  const incoming = model.accountOperationPresentation(op, "recipient");
  assert.equal(incoming.direction, "incoming");
  assert.deepEqual(incoming.delta, { sign: "+", amount: op.amount, asset: "XLM" });
  assert.ok(incoming.parts.some(p => p.kind === "text" && p.text.includes("received")));
  const outgoing = model.accountOperationPresentation(op, "sender");
  assert.equal(outgoing.direction, "outgoing");
  assert.deepEqual(outgoing.delta, { sign: "−", amount: op.amount, asset: "XLM" });
  assert.ok(outgoing.parts.some(p => p.kind === "text" && p.text.includes("sent")));
});
test("failed or self-directed operations never display a committed positive or negative payment", () => {
  assert.equal(typeof model.accountOperationPresentation, "function");
  const failed = model.accountOperationPresentation({ ...op, transaction_successful: false }, "recipient");
  assert.equal(failed.delta, null);
  assert.ok(failed.parts.some(p => p.kind === "text" && p.text.includes("attempted")));
  assert.equal(model.accountOperationPresentation({ ...op, to: "sender" }, "sender").delta, null);
});
test("path payment rows use executed source quantities, never a send maximum or receive minimum", () => {
  assert.equal(typeof model.accountOperationPresentation, "function");
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const path = { ...op, type: "path_payment_strict_receive", amount: "10.0000000", source_amount: "52.0000001", source_max: "100", source_asset_type: "native", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer };
  assert.deepEqual(model.accountOperationPresentation(path, "sender").delta, { sign: "−", amount: "52.0000001", asset: "XLM" });
  assert.deepEqual(model.accountOperationPresentation(path, "recipient").delta, { sign: "+", amount: "10.0000000", asset: "USDC:" + issuer });
  assert.equal(model.accountOperationPresentation({ ...path, source_amount: undefined }, "sender").delta, null);
});

test("path payment rows retain a supported leg independently and omit conflicting or unavailable legs", () => {
  const path = { ...op, type: "path_payment_strict_send", amount: "1.0000000", destination_min: "1.0000001", source_amount: "2.0000001", source_asset_type: "native" };
  const outgoing = model.accountOperationPresentation(path, "sender");
  assert.deepEqual(outgoing.delta, { sign: "−", amount: "2.0000001", asset: "XLM" });
  assert.match(outgoing.description, /amount unavailable/);
  assert.equal(model.accountOperationPresentation(path, "recipient").delta, null);
  const conflict = { ...path, destination_min: "1", send_amount: "2.0000000" };
  assert.equal(model.accountOperationPresentation(conflict, "sender").delta, null);
  assert.deepEqual(model.accountOperationPresentation(conflict, "recipient").delta, { sign: "+", amount: "1.0000000", asset: "XLM" });
  const failure = { ...path, amount: "0.0000000", transaction_successful: false };
  assert.match(model.accountOperationPresentation(failure, "recipient").description, /amount unavailable/);
  assert.doesNotMatch(model.accountOperationPresentation(failure, "recipient").description, /0\.0000000/);
});
