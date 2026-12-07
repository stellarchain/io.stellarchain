import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  transactionMovements,
  transactionExplanation,
  operationAsset,
  type EvidenceTransaction,
  type EvidenceOperation,
} from "../src/lib/transaction-evidence";
import * as evidence from "../src/lib/transaction-evidence";
import { decodeOperationValue, decodeTransactionOutcome } from "../src/lib/transaction-xdr";
import { operationDescription } from "../src/lib/entity-breakdown";
import { operationMuxedDestinations } from "../src/lib/operation-muxed-destinations";
import { parseTransactionOperations } from "../src/lib/transaction-detail-model";
import { nativeToScVal, Address, encodeMuxedContractAddress, xdr } from "@stellar/stellar-sdk/base";

test("expanded operation values keep large integers exact and render bytes as hex rather than JSON byte indexes", () => {
  const decode = (value: Parameters<typeof nativeToScVal>[0], options?: Parameters<typeof nativeToScVal>[1]) => decodeOperationValue(nativeToScVal(value, options).toXdr("base64"));
  assert.deepEqual(decode(BigInt("-170141183460469231731687303715884105728"), { type: "i128" }), { type: "i128", value: "-170141183460469231731687303715884105728" });
  assert.deepEqual(decode(new Uint8Array([0, 1, 254, 255])), { type: "bytes", value: "0x0001feff" });
  assert.deepEqual(decode(BigInt("9007199254740993"), { type: "u64" }), { type: "u64", value: "9007199254740993" });
});
test("expanded values retain address identity, container order, and explicit decoding failures", () => {
  const id = "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5";
  assert.deepEqual(decodeOperationValue(new Address(id).toScVal().toXdr("base64")), { type: "address", value: id });
  const tree = decodeOperationValue(nativeToScVal([false, new Map([["answer", BigInt("42")]])]).toXdr("base64"));
  assert.deepEqual(tree, { type: "vec", children: [{ type: "bool", value: "false" }, { type: "map", entries: [{ key: { type: "string", value: "answer" }, value: { type: "u64", value: "42" } }] }] });
  assert.equal(decodeOperationValue("invalid").type, "undecoded");
});
test("Soroban strings preserve UTF-8 text and identify invalid UTF-8 bytes", () => {
  const decode = (value: string | Uint8Array) =>
    decodeOperationValue(nativeToScVal(value, { type: "string" }).toXdr("base64"));
  assert.deepEqual(decode(""), { type: "string", value: "" });
  assert.deepEqual(decode(" A   B\nC "), { type: "string", value: " A   B\nC " });
  assert.deepEqual(decode("0xff"), { type: "string", value: "0xff" });
  assert.deepEqual(decode(Uint8Array.of(255)), { type: "string", value: "0xff", invalidUtf8: true });
});
const tx = {
  successful: true,
  operation_count: 1,
  ledger: 100,
  fee_charged: "100",
} as EvidenceTransaction;
const payment = {
  id: "1",
  type: "payment",
  source_account: "GSource",
  to: "GDestination",
  amount: "9007199254740993.0000001",
  asset_type: "native",
  transaction_successful: true,
} as EvidenceOperation;
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const invocation: EvidenceOperation = {
  id: "2", type: "invoke_host_function", source_account: issuer,
  transaction_hash: "a".repeat(64), transaction_successful: true,
};
const parameter = (type: string, value: xdr.ScVal) => ({ type, value: value.toXdr("base64") });
const invocationTarget = parameter("Address", new Address(contract).toScVal());
const invocationSymbol = parameter("Symbol", nativeToScVal("inspect", { type: "symbol" }));

test("invocation evidence requires a typed contract and symbol and agrees with the host function", () => {
  const stringTarget = (text: string) => parameter("Address", nativeToScVal(text, { type: "string" }));
  const stringMethod = parameter("Symbol", nativeToScVal("inspect", { type: "string" }));
  for (const [host, parameters] of [
    ["invoke_contract", [stringTarget(contract), invocationSymbol]],
    ["invoke_contract", [stringTarget("CnotAContract"), invocationSymbol]],
    ["invoke_contract", [invocationTarget, stringMethod]],
    ["create_contract", [invocationTarget, invocationSymbol]],
    ["HostFunctionTypeHostFunctionTypeCreateContract", [invocationTarget, invocationSymbol]],
    ["HostFunctionTypeHostFunctionTypeCreateContractV2", [invocationTarget, invocationSymbol]],
    ["HostFunctionTypeHostFunctionTypeUploadContractWasm", [invocationTarget, invocationSymbol]],
  ] as const) {
    const record = { ...invocation, function: host, parameters: [...parameters] };
    assert.equal(evidence.operationParameters(record), record.parameters);
    assert.equal(evidence.decodeInvocation(record), null);
    assert.equal(operationDescription(record).contract, undefined);
    assert.match(transactionExplanation(tx, [record]), /^1 operation completed/);
  }
});

test("a typed invocation retains its exact target, symbol and undecoded arguments with or without a host label", () => {
  const argument = parameter("U128", nativeToScVal(BigInt("9007199254740993"), { type: "u128" }));
  const undecoded = { type: "Unknown", value: "invalid" };
  const parameters = [invocationTarget, invocationSymbol, argument, undecoded];
  for (const host of ["invoke_contract", "HostFunctionTypeHostFunctionTypeInvokeContract", undefined, null, ""]) {
    const record = { ...invocation, function: host, parameters };
    const call = evidence.decodeInvocation(record);
    assert.deepEqual(call, { contract, functionName: "inspect", arguments: [argument, undecoded] });
    assert.equal(call?.arguments[1], undecoded);
    assert.match(transactionExplanation(tx, [record]), /^Executed 1 Soroban invocation of inspect\./);
  }
});

test("Soroban destination observations require a committed mint or transfer to a valid base contract", () => {
  const base = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
  const muxedId = "18446744073709551615";
  const transfer = { type: "transfer", to: base, destination_muxed_id: muxedId };
  const changes = [
    transfer,
    { ...transfer, type: "mint", destination_muxed_id: "0" },
    { ...transfer, type: "burn" },
    { ...transfer, to: base.slice(0, -1) + "A" },
    { ...transfer, destination_muxed_id: "01" },
    { ...transfer, destination_muxed_id: 1 },
    { ...transfer, destination_muxed_id: "18446744073709551616" },
  ];
  const operation: EvidenceOperation = {
    ...payment, type: "invoke_host_function",
    asset_balance_changes: changes,
  };
  assert.deepEqual(operationMuxedDestinations(operation), [
    { index: 1, type: "transfer", address: encodeMuxedContractAddress(base, muxedId), base, muxedId },
    { index: 2, type: "mint", address: encodeMuxedContractAddress(base, "0"), base, muxedId: "0" },
  ]);
  assert.deepEqual(operationMuxedDestinations({ ...operation, transaction_successful: false }), []);
  assert.deepEqual(operationMuxedDestinations({ ...operation, transaction_successful: undefined }), []);
});

test("payment evidence retains exact decimal values and source record linkage", () => {
  const [m] = transactionMovements(tx, [payment]);
  assert.equal(m.amount, "9007199254740993.0000001");
  assert.equal(m.operationId, "1");
  assert.equal(m.asset, "XLM");
  assert.match(
    transactionExplanation(tx, [payment]),
    /9007199254740993.0000001 XLM/,
  );
});

const movementTransaction = { ...tx, hash: invocation.transaction_hash };
const movementRecipient = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const movementRecord = { ...invocation, from: issuer, to: movementRecipient, asset_type: "native" };
function loadedMovementRecord(source: unknown) {
  const loaded = parseTransactionOperations({ _embedded: { records: [source] } }, movementTransaction);
  assert.equal(loaded.complete, true);
  assert.equal(loaded.records[0], source);
  return loaded.records;
}

test("transaction movement evidence withholds malformed Classic amounts and retains the source row", () => {
  for (const value of ["0.00000001", "1e2", "-1", 2]) {
    const direct = { ...movementRecord, type: "payment", amount: value };
    const funding = { ...movementRecord, type: "create_account", account: movementRecipient, starting_balance: value };
    for (const record of [direct, funding]) {
      const loaded = loadedMovementRecord(record);
      assert.deepEqual(transactionMovements(movementTransaction, loaded), []);
      assert.match(transactionExplanation(movementTransaction, loaded), /^1 operation completed/);
    }
  }
  for (const value of ["0", "0007.0000001", "900719925.4740993"]) {
    const direct = loadedMovementRecord({ ...movementRecord, type: "payment", amount: value });
    assert.equal(transactionMovements(movementTransaction, direct)[0]?.amount, value);
  }
});

test("path movement evidence checks the reported source amount independently", () => {
  const path = {
    ...movementRecord, type: "path_payment_strict_send", amount: "1.0000001", source_asset_type: "native",
    source_amount: "0.00000001", send_amount: "2.0000001",
  };
  const loaded = loadedMovementRecord(path);
  const [move] = transactionMovements(movementTransaction, loaded);
  assert.equal(move.amount, "1.0000001");
  assert.equal(move.sendAsset, "XLM");
  assert.equal(move.sendAmount, undefined);
  assert.doesNotMatch(transactionExplanation(movementTransaction, loaded), /sending 0\.00000001/);
  const legacy = loadedMovementRecord({ ...path, source_amount: undefined });
  assert.equal(transactionMovements(movementTransaction, legacy)[0]?.sendAmount, "2.0000001");
  const invalidDestination = loadedMovementRecord({ ...path, amount: "0.00000001", source_amount: "2.0000001" });
  assert.deepEqual(transactionMovements(movementTransaction, invalidDestination), []);
});

test("path movement evidence reconciles exact aliases and successful limits without changing raw records", () => {
  const path = { ...movementRecord, type: "path_payment_strict_receive", amount: "1.0000001",
    source_asset_type: "native", source_amount: "0900719925474.0993001", source_max: "900719925474.0993001" };
  const check = (overrides: Record<string, unknown>) => transactionMovements(movementTransaction, loadedMovementRecord({ ...path, ...overrides }));
  assert.equal(check({ send_amount: "900719925474.0993001" })[0]?.sendAmount, path.source_amount);
  assert.equal(check({ send_amount: "900719925474.0993002" })[0]?.sendAmount, undefined);
  assert.equal(check({ source_max: "900719925474.0993000" })[0]?.sendAmount, undefined);
  assert.equal(check({ source_max: "900719925474.09930001" })[0]?.sendAmount, undefined);
  assert.equal(check({ source_amount: "0", source_max: undefined })[0]?.sendAmount, undefined);
  assert.equal(check({ source_amount: "0", source_max: "0.0000000" })[0]?.sendAmount, undefined);
  assert.equal(check({ source_amount: "922337203685.4775808", source_max: undefined })[0]?.sendAmount, undefined);
  assert.equal(check({ source_max: undefined })[0]?.sendAmount, path.source_amount);
  assert.equal(transactionMovements(movementTransaction, [{ ...path, transaction_successful: undefined, source_max: "3" }])[0]?.sendAmount, undefined);
  assert.deepEqual(check({ type: "path_payment_strict_send", destination_min: "1.0000002" }), []);
  assert.deepEqual(check({ type: "path_payment_strict_send", destination_min: "0" }), []);
  assert.deepEqual(check({ amount: "0.0000000" }), []);
});

test("reported Soroban transfers skip malformed children and retain exact provider precision", () => {
  const amount = "0.000000010000000001";
  const transfer = { type: "transfer", from: issuer, to: contract, asset_type: "credit_alphanum4", asset_code: "TOK", asset_issuer: issuer, amount };
  const changes = [
    null, false, [], { ...transfer, amount: 5 }, { ...transfer, amount: "bad" },
    { ...transfer, amount: "-1" }, { ...transfer, from: {} }, { ...transfer, to: null },
    { ...transfer, type: "mint" }, { ...transfer, type: "burn" }, transfer,
  ];
  const loaded = loadedMovementRecord({ ...invocation, asset_balance_changes: changes });
  assert.equal(loaded[0].asset_balance_changes, changes);
  assert.deepEqual(transactionMovements(movementTransaction, loaded), [
    { operationId: invocation.id, from: issuer, to: contract, amount, asset: `TOK:${issuer}`, kind: "Soroban transfer" },
  ]);
});

test("conflicting or inexact operation identities withhold the asset and retain payment lineage", () => {
  const issued = { ...payment, asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer };
  assert.equal(operationAsset(issued), "USDC:" + issuer);
  assert.equal(operationAsset({ ...issued, asset: "USDC:" + issuer }), "USDC:" + issuer);
  for (const op of [
    { ...issued, asset: "XLM" },
    { ...issued, asset_type: "native" },
    { ...issued, asset_code: "LONGTOKEN" },
    { ...issued, asset_issuer: undefined },
    { ...issued, asset_issuer: issuer.slice(0, -1) + "A" },
  ]) {
    assert.equal(operationAsset(op), "Unavailable asset identity");
    const [movement] = transactionMovements(tx, [op]);
    assert.equal(movement.asset, "Unavailable asset identity");
    assert.equal(movement.operationId, payment.id);
    assert.equal(movement.amount, payment.amount);
  }
  assert.equal(operationAsset({ ...issued, asset_type: "credit_alphanum12" }), "USDC:" + issuer);
  assert.equal(operationAsset({ ...issued, asset_code: "LONGTOKEN", asset_type: "credit_alphanum12" }), "LONGTOKEN:" + issuer);
  const [path] = transactionMovements(tx, [{ ...payment, type: "path_payment_strict_send", amount: "922337203685.4775807", source_amount: "0.0000001", source_asset: "XLM", source_asset_type: "credit_alphanum4", source_asset_code: "USDC", source_asset_issuer: issuer }]);
  assert.equal(path.asset, "XLM");
  assert.equal(path.sendAsset, "Unavailable asset identity");
  assert.equal(path.sendAmount, "0.0000001");
});
test("failed execution never claims a completed movement; Soroban names are not transfer evidence", () => {
  assert.deepEqual(
    transactionMovements({ ...tx, successful: false }, [payment]),
    [],
  );
  assert.match(
    transactionExplanation({ ...tx, successful: false }, [payment]),
    /did not commit/,
  );
  assert.deepEqual(
    transactionMovements(tx, [
      { ...payment, type: "invoke_host_function", function: "transfer" },
    ]),
    [],
  );
});

test("Soroban movements require explicit balance-change evidence and retain exact asset identity", () => {
  const op = {
    ...payment,
    type: "invoke_host_function",
    asset_balance_changes: [
      {
        type: "transfer",
        from: "CContract",
        to: "GAccount",
        amount: "0.0000001",
        asset_type: "credit_alphanum4",
        asset_code: "USDC",
        asset_issuer: issuer,
      },
    ],
  };
  const [m] = transactionMovements(tx, [op]);
  assert.equal(m.kind, "Soroban transfer");
  assert.equal(m.amount, "0.0000001");
  assert.equal(m.asset, "USDC:" + issuer);
  assert.deepEqual(
    transactionMovements({ ...tx, successful: false }, [op]),
    [],
  );
});

test("Soroban transfers with contradictory or malformed asset identities stay unclassified", () => {
  const change = { type: "transfer", from: "CContract", to: "GAccount", amount: "0.0000001", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer };
  const op = { ...payment, type: "invoke_host_function", asset_balance_changes: [
    { ...change, asset: "XLM" },
    { ...change, asset_type: "native" },
    { ...change, asset_issuer: "GIssuer" },
    change,
  ] };
  assert.deepEqual(transactionMovements(tx, [op]), [{ operationId: payment.id, from: change.from, to: change.to, amount: change.amount, asset: "USDC:" + issuer, kind: "Soroban transfer" }]);
});

const ext = { v: 0 } as const;
const encodeResult = (result: xdr.TransactionResultResultWire) => xdr.TransactionResult.fromXdrObject({
  feeCharged: BigInt(100), result, ext,
}).toXdr("base64");
const trappedOperation = { code: 0, tr: { type: 24, invokeHostFunctionResult: { code: -2 } } } as const;
const trappedResult = { index: 1, action: "invokeHostFunction", code: "invokeHostFunctionTrapped" };

test("official SDK decoding exposes the transaction and each operation failure", () => {
  const encoded = encodeResult({ code: -1, results: [trappedOperation, { code: -1 }] });
  assert.deepEqual(decodeTransactionOutcome(encoded), {
    code: "txFailed",
    operations: [trappedResult, { index: 2, action: "Operation", code: "opBadAuth" }],
    failure: {
      code: "txFailed",
      operations: [trappedResult, { index: 2, action: "Operation", code: "opBadAuth" }],
    },
  });
});

test("failure evidence keeps the exact positions of failing operations and omits successful attempts", () => {
  const encoded = encodeResult({
    code: -1,
    results: [
      { code: 0, tr: { type: 16, beginSponsoringFutureReservesResult: { code: 0 } } },
      { code: 0, tr: { type: 0, createAccountResult: { code: -3 } } },
      { code: -2 },
    ],
  });
  const outcome = decodeTransactionOutcome(encoded);
  assert.equal(outcome.operations[0].code, "beginSponsoringFutureReservesSuccess");
  assert.deepEqual(outcome.failure, {
    code: "txFailed",
    operations: [
      { index: 2, action: "createAccount", code: "createAccountLowReserve" },
      { index: 3, action: "Operation", code: "opNoAccount" },
    ],
  });
});

test("a fee bump keeps its outer outcome and ordered inner operation results", () => {
  const encoded = encodeResult({
    code: -13,
    innerResultPair: {
      transactionHash: new Uint8Array(32).fill(1),
      result: { feeCharged: BigInt(0), result: { code: -1, results: [trappedOperation] }, ext },
    },
  });
  assert.deepEqual(decodeTransactionOutcome(encoded), {
    code: "txFeeBumpInnerFailed",
    operations: [trappedResult],
    failure: { code: "txFailed", operations: [trappedResult] },
  });

  const live: Pick<EvidenceTransaction, "result_xdr"> = JSON.parse(
    readFileSync(new URL("./fixtures/transaction-work-fee-bump.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(decodeTransactionOutcome(live.result_xdr), {
    code: "txFeeBumpInnerSuccess",
    operations: [{ index: 1, action: "invokeHostFunction", code: "invokeHostFunctionSuccess" }],
  });
});

test("an early rejection keeps its code while absent or malformed XDR supplies no outcome", () => {
  const rejected = encodeResult({ code: -5 });
  assert.deepEqual(decodeTransactionOutcome(rejected), {
    code: "txBadSeq", operations: [], failure: { code: "txBadSeq", operations: [] },
  });

  for (const value of [undefined, "", "invalid"]) {
    assert.deepEqual(decodeTransactionOutcome(value), { code: null, operations: [] });
  }
});
