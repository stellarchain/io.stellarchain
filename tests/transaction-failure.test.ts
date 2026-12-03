import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { xdr } from "@stellar/stellar-sdk/base";
import { sorobanFailure, type SorobanFailure } from "../src/lib/soroban-execution";
import { explainStellarResult } from "../src/lib/stellar-result-explanations";
import { decodeTransactionMetaDetails } from "../src/lib/transaction-detail-model";
import { decodeTransactionOutcome, type TransactionOutcome } from "../src/lib/transaction-evidence";
import { diagnoseFailure, traceSteps } from "../src/lib/transaction-failure";

const ext = { v: 0 } as const;
const outcomeOf = (result: xdr.TransactionResultResultWire) =>
  decodeTransactionOutcome(xdr.TransactionResult.fromXdrObject({ feeCharged: BigInt(300), result, ext }).toXdr("base64"));
const paid = { code: 0, tr: { type: 1, paymentResult: { code: 0 } } } as const;
const lowReserve = { code: 0, tr: { type: 0, createAccountResult: { code: -3 } } } as const;
const trapped = { code: 0, tr: { type: 24, invokeHostFunctionResult: { code: -2 } } } as const;
const SENTENCE = /^\S.+\.$/;
const contractError: SorobanFailure = { kind: "Contract", code: "#2", contract: null, functionName: "t", message: null, args: [] };

test("an operation failure names the first failed operation, its reason, its exact code and what to change", () => {
  const diagnosis = diagnoseFailure(outcomeOf({ code: -1, results: [paid, lowReserve, { code: -2 }] }), 3);
  assert.equal(diagnosis.scope, "operation");
  assert.equal(diagnosis.outer, "txFailed");
  assert.equal(diagnosis.code, "createAccountLowReserve");
  assert.equal(diagnosis.reason, explainStellarResult("createAccountLowReserve"));
  assert.match(diagnosis.fix ?? "", SENTENCE);
  assert.equal(diagnosis.first?.index, 2);
  assert.equal(diagnosis.failedCount, 2);
  assert.equal(diagnosis.feeBump, false);
  assert.equal(diagnosis.sequenceUsed, true);
});

test("every operation result is kept in order, so a rolled-back success and a later failure read as such", () => {
  const { steps } = diagnoseFailure(outcomeOf({ code: -1, results: [paid, lowReserve, { code: -2 }] }), 3);
  assert.deepEqual(steps.map(({ index, code, failed }) => [index, code, failed]), [
    [1, "paymentSuccess", false],
    [2, "createAccountLowReserve", true],
    [3, "opNoAccount", true],
  ]);
  assert.equal(steps[0].reason, undefined);
  assert.equal(steps[2].reason, explainStellarResult("opNoAccount"));
});

test("a transaction rejected before its operations ran is attributed to the transaction", () => {
  const diagnosis = diagnoseFailure(outcomeOf({ code: -5 }), 2);
  assert.equal(diagnosis.scope, "transaction");
  assert.equal(diagnosis.code, "txBadSeq");
  assert.equal(diagnosis.reason, explainStellarResult("txBadSeq"));
  assert.match(diagnosis.fix ?? "", SENTENCE);
  assert.deepEqual(diagnosis.steps, []);
  assert.equal(diagnosis.first, undefined);
  assert.equal(diagnosis.sequenceUsed, false, "a rejected transaction applied nothing, so the claim is not made");
});

test("a fee bump's failure is diagnosed through its inner transaction", () => {
  const diagnosis = diagnoseFailure(outcomeOf({
    code: -13,
    innerResultPair: { transactionHash: new Uint8Array(32).fill(1), result: { feeCharged: BigInt(0), result: { code: -1, results: [trapped] }, ext } },
  }), 1);
  assert.equal(diagnosis.outer, "txFeeBumpInnerFailed");
  assert.equal(diagnosis.feeBump, true);
  assert.equal(diagnosis.scope, "operation");
  assert.equal(diagnosis.code, "invokeHostFunctionTrapped");
});

test("results that do not match the operation count name no operation and no operation cause", () => {
  const diagnosis = diagnoseFailure(outcomeOf({ code: -1, results: [paid, lowReserve] }), 3);
  assert.equal(diagnosis.scope, "unattributed");
  assert.equal(diagnosis.code, "txFailed");
  assert.equal(diagnosis.reason, "One or more operations failed. A specific operation result could not be verified.");
  assert.equal(diagnosis.resultCount, 2);
  assert.deepEqual(diagnosis.steps, []);
  assert.equal(diagnosis.first, undefined);
  assert.equal(diagnosis.fix, undefined);
});

test("a missing or malformed result says only that it cannot be read", () => {
  for (const value of [undefined, "", "invalid"]) {
    const diagnosis = diagnoseFailure(decodeTransactionOutcome(value), 1);
    assert.equal(diagnosis.scope, "unreadable", String(value));
    assert.equal(diagnosis.code, null);
    assert.equal(diagnosis.reason, "The recorded result does not include a readable failure reason.");
    assert.equal(diagnosis.fix, undefined);
    assert.equal(diagnosis.sequenceUsed, false);
  }
});

test("an unrecognised code is reported as recorded, without an invented cause or remedy", () => {
  const future = { index: 1, action: "futureOperation", code: "futureOperationFailed" };
  const operation: TransactionOutcome = { code: "txFailed", operations: [future], failure: { code: "txFailed", operations: [future] } };
  assert.deepEqual([diagnoseFailure(operation, 1).reason, diagnoseFailure(operation, 1).fix], ["Stellar recorded this failure code.", undefined]);
  const rejected: TransactionOutcome = { code: "txFutureRejection", operations: [], failure: { code: "txFutureRejection", operations: [] } };
  assert.deepEqual([diagnoseFailure(rejected, 1).reason, diagnoseFailure(rejected, 1).fix], ["Stellar recorded this failure code.", undefined]);
});

test("a contract's error is attached only when the first failure is the contract call", () => {
  assert.deepEqual(diagnoseFailure(outcomeOf({ code: -1, results: [trapped] }), 1, contractError).contract, contractError);
  assert.equal(diagnoseFailure(outcomeOf({ code: -1, results: [lowReserve, trapped] }), 2, contractError).contract, undefined);
  assert.equal(diagnoseFailure(outcomeOf({ code: -1, results: [trapped] }), 1, null).contract, undefined);
});

test("a recorded failed contract call is explained from its result and its diagnostics together", () => {
  const recorded = JSON.parse(readFileSync(new URL("./fixtures/soroban-contract-error.json", import.meta.url), "utf8"));
  const contract = sorobanFailure(decodeTransactionMetaDetails(recorded.result_meta_xdr)?.executionMeta ?? null);
  const diagnosis = diagnoseFailure(decodeTransactionOutcome(recorded.result_xdr), recorded.operation_count, contract);
  assert.equal(recorded.successful, false);
  assert.equal(diagnosis.scope, "operation");
  assert.equal(diagnosis.code, "invokeHostFunctionTrapped");
  assert.equal(diagnosis.contract?.code, "#2");
  assert.equal(diagnosis.contract?.functionName, "t");
  assert.match(diagnosis.fix ?? "", SENTENCE);
});

test("the trace keeps failures first, then the earliest successes, in transaction order", () => {
  // S = succeeded, F = failed, by position.
  const shape = (outcomes: string) => diagnoseFailure(outcomeOf({ code: -1, results: [...outcomes].map(o => (o === "F" ? lowReserve : paid)) }), outcomes.length).steps;
  const shown = (outcomes: string, limit = 2) => traceSteps(shape(outcomes), limit).map(step => `${step.index}${step.failed ? "F" : "S"}`).join(" ");
  assert.equal(shown("F"), "1F", "a single failed operation");
  assert.equal(shown("SF"), "1S 2F", "the most common shape: a success rolled back by a later failure");
  assert.equal(shown("FF"), "1F 2F");
  assert.equal(shown("SFF"), "2F 3F", "failures take the rows before a success");
  assert.equal(shown("FSS"), "1F 2S");
  assert.equal(shown("SSF"), "1S 3F", "the earliest success fills the remaining row");
  assert.equal(shown("FFFF"), "1F 2F", "never more rows than the limit");
  assert.equal(shown("SFSF", 6), "1S 2F 3S 4F", "a larger limit keeps every result in order");
});

test("the trace is empty without results or room", () => {
  assert.deepEqual(traceSteps([], 2), []);
  const steps = diagnoseFailure(outcomeOf({ code: -1, results: [paid, lowReserve] }), 2).steps;
  assert.deepEqual(traceSteps(steps, 0), []);
});
