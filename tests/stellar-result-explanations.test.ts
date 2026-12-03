import { strict as assert } from "node:assert";
import { test } from "node:test";
import { xdr } from "@stellar/stellar-sdk/base";
import { explainStellarResult, stellarResultFix } from "../src/lib/stellar-result-explanations";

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

// Failures with no change a signer can make in general: the cause is elsewhere,
// or the operation cannot succeed as asked. Each was reviewed against the protocol.
const NO_GENERAL_REMEDY = new Set([
  "txFailed", "txInternalError", "txNotSupported", "txFeeBumpInnerFailed", "txFrozenKeyAccessed", "opNotSupported",
  "accountMergeImmutableSet", "accountMergeSeqnumTooFar", "setOptionsCantChange", "manageDataNotSupportedYet",
  "inflationNotTime", "allowTrustTrustNotRequired", "beginSponsoringFutureReservesRecursive",
  "clawbackNotClawbackEnabled", "clawbackNoTrust", "clawbackClaimableBalanceNotClawbackEnabled",
]);

function sdkCodes() {
  const codes: { code: string; value: number }[] = [];
  for (const [, family] of Object.entries(xdr).filter(([name]) => name.endsWith("ResultCode"))) {
    for (const [code, value] of Object.entries(family)) {
      if (value && typeof value === "object" && "value" in value && typeof value.value === "number") codes.push({ code, value: value.value });
    }
  }
  return codes;
}

test("every known failure has a remedy unless none exists in general, and successes have none", () => {
  const failures = sdkCodes().filter(({ value }) => value < 0).map(({ code }) => code);
  assert.ok(failures.length > 100);
  const missing = failures.filter(code => !stellarResultFix(code) && !NO_GENERAL_REMEDY.has(code));
  assert.deepEqual(missing, [], "failures without a remedy or a reviewed reason for none");
  for (const code of NO_GENERAL_REMEDY) {
    assert.ok(failures.includes(code), `${code} is a known failure`);
    assert.equal(stellarResultFix(code), undefined, code);
  }
  for (const { code, value } of sdkCodes().filter(({ value }) => value >= 0)) assert.equal(stellarResultFix(code), undefined, `${code} (${value})`);
});

test("each remedy is one plain instruction for a failure that also has an explanation", () => {
  for (const { code } of sdkCodes()) {
    const fix = stellarResultFix(code);
    if (!fix) continue;
    assert.match(fix, /^[A-Z].+\.$/, code);
    assert.ok(explainStellarResult(code), `${code} has a remedy but no explanation`);
  }
  assert.match(stellarResultFix("paymentUnderfunded") ?? "", /reserve/);
  assert.match(stellarResultFix("txBadSeq") ?? "", /sequence number/);
});

test("unknown names have no remedy", () => {
  for (const code of ["", "unknownFailure", "PAYMENT_UNDERFUNDED", "paymentUnderfunded ", "__proto__", "constructor", "hasOwnProperty", "toString"]) {
    assert.equal(stellarResultFix(code), undefined, code);
  }
});
