import { test } from "node:test";
import assert from "node:assert/strict";
import {
  transactionMovements,
  transactionExplanation,
  type EvidenceTransaction,
  type EvidenceOperation,
} from "../src/lib/transaction-evidence";
import * as evidence from "../src/lib/transaction-evidence";
import { operationMuxedDestinations } from "../src/lib/operation-muxed-destinations";
import { nativeToScVal, Address, encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";

test("expanded operation values keep large integers exact and render bytes as hex rather than JSON byte indexes", () => {
  assert.equal(typeof evidence.decodeOperationValue, "function");
  const decode = (value: Parameters<typeof nativeToScVal>[0], options?: Parameters<typeof nativeToScVal>[1]) => evidence.decodeOperationValue(nativeToScVal(value, options).toXdr("base64"));
  assert.deepEqual(decode(BigInt("-170141183460469231731687303715884105728"), { type: "i128" }), { type: "i128", value: "-170141183460469231731687303715884105728" });
  assert.deepEqual(decode(new Uint8Array([0, 1, 254, 255])), { type: "bytes", value: "0x0001feff" });
  assert.deepEqual(decode(BigInt("9007199254740993"), { type: "u64" }), { type: "u64", value: "9007199254740993" });
});
test("expanded values retain address identity, container order, and explicit decoding failures", () => {
  assert.equal(typeof evidence.decodeOperationValue, "function");
  const id = "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5";
  assert.deepEqual(evidence.decodeOperationValue(new Address(id).toScVal().toXdr("base64")), { type: "address", value: id });
  const tree = evidence.decodeOperationValue(nativeToScVal([false, new Map([["answer", BigInt("42")]])]).toXdr("base64"));
  assert.deepEqual(tree, { type: "vec", children: [{ type: "bool", value: "false" }, { type: "map", entries: [{ key: { type: "string", value: "answer" }, value: { type: "u64", value: "42" } }] }] });
  assert.equal(evidence.decodeOperationValue("invalid").type, "undecoded");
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
        asset_issuer: "GIssuer",
      },
    ],
  };
  const [m] = transactionMovements(tx, [op]);
  assert.equal(m.kind, "Soroban transfer");
  assert.equal(m.amount, "0.0000001");
  assert.equal(m.asset, "USDC:GIssuer");
  assert.deepEqual(
    transactionMovements({ ...tx, successful: false }, [op]),
    [],
  );
});

test("official SDK decoding exposes operation-level failure evidence", async () => {
  const { xdr } = await import("@stellar/stellar-sdk/base");
  const { transactionOperationResults } =
    await import("../src/lib/transaction-evidence");
  const encoded = xdr.TransactionResult.fromXdrObject({
    feeCharged: BigInt(100),
    result: {
      code: -1,
      results: [
        { code: 0, tr: { type: 24, invokeHostFunctionResult: { code: -2 } } },
      ],
    },
    ext: { v: 0 },
  }).toXdr("base64");
  assert.deepEqual(transactionOperationResults(encoded), [
    {
      index: 1,
      action: "invokeHostFunction",
      code: "invokeHostFunctionTrapped",
    },
  ]);
});
