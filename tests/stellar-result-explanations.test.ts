import { strict as assert } from "node:assert";
import { test } from "node:test";
import { xdr } from "@stellar/stellar-sdk/base";
import { explainStellarResult } from "../src/lib/stellar-result-explanations";

test("the decoded failures from the live sponsored creation have exact plain-English explanations", () => {
  const result = xdr.TransactionResult.fromXdr("AAAAAAAAASz/////AAAAAwAAAAAAAAAQAAAAAAAAAAAAAAAA/////f////4AAAAA", "base64").result;
  assert.equal(result.type, "txFailed");
  assert.equal(explainStellarResult(result.type), "One or more operations failed.");
  if (result.type !== "txFailed") assert.fail("Expected ordered failed transaction results");
  const [begin, create, end] = result.results;
  assert.equal(begin.type, "opInner");
  assert.equal(create.type, "opInner");
  if (begin.type !== "opInner" || create.type !== "opInner") assert.fail("Expected operation-specific result codes");
  assert.equal(explainStellarResult(begin.tr.value.type), undefined);
  assert.equal(explainStellarResult(create.tr.value.type), "The account could not be created because the minimum XLM reserve was not covered.");
  assert.equal(explainStellarResult(end.type), "The operation’s source account does not exist.");
});

test("the installed SDK's known failure codes have copy and successes have none", () => {
  const families = Object.entries(xdr).filter(([name]) => name.endsWith("ResultCode"));
  assert.ok(families.length > 0);
  for (const [name, family] of families) {
    let hasMembers = false;
    for (const [code, value] of Object.entries(family)) {
      if (!value || typeof value !== "object" || !("value" in value) || typeof value.value !== "number") continue;
      hasMembers = true;
      const copy = explainStellarResult(code);
      if (value.value >= 0) assert.equal(copy, undefined, code);
      else assert.match(copy ?? "", /^\S.+\.$/, code);
    }
    assert.ok(hasMembers, `${name} must expose result members`);
  }
});

test("unknown wires and names are left for the caller without implying a cause", () => {
  for (const code of ["", "unknownFailure", "CREATE_ACCOUNT_LOW_RESERVE", "create_account_low_reserve", "createAccountLowReserve ", "__proto__", "constructor", "toString"]) {
    assert.equal(explainStellarResult(code), undefined, code);
  }
  assert.match(explainStellarResult("paymentLineFull") ?? "", /receive|receiving/i);
  assert.match(explainStellarResult("pathPaymentStrictReceiveOverSendmax") ?? "", /send limit/i);
  assert.match(explainStellarResult("pathPaymentStrictSendUnderDestmin") ?? "", /minimum/i);
  assert.match(explainStellarResult("invokeHostFunctionEntryArchived") ?? "", /archived/i);
});
