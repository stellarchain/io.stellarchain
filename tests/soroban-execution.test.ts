import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hash, nativeToScVal, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORK } from "../src/lib/orion-origin.mjs";
import { admitSorobanTrace, decodeSorobanAuthorization, decodeSorobanExecution, sorobanFailure } from "../src/lib/soroban-execution";

const live = JSON.parse(readFileSync(new URL("./fixtures/transaction-work-fee-bump.json", import.meta.url), "utf8"));
const ext = { v: 0 } as const;
const contract = new Uint8Array(32).fill(1);
const child = new Uint8Array(32).fill(2);
const address = { type: 1, contractId: contract } as const;
const symbol = (name: string) => nativeToScVal(name, { type: "symbol" }).toXdrObject();
const value = (n: bigint) => nativeToScVal(n, { type: "u128" }).toXdrObject();
const contractKey = { contract: address, durability: 1, key: symbol("COUNTER") } as const;
const ttlHash = hash(xdr.LedgerKey.fromXdrObject({ type: 6, contractData: contractKey }).toXdr());
const entry = (n: bigint) => ({ lastModifiedLedgerSeq: 7, ext, data: { type: 6, contractData: { ext, ...contractKey, val: value(n) } } }) as const;
const ttl = (liveUntilLedgerSeq: number) => ({ lastModifiedLedgerSeq: 7, ext, data: { type: 9, ttl: { keyHash: ttlHash, liveUntilLedgerSeq } } }) as const;
const event = (type: number, contractId: Uint8Array | null, topics: xdr.ScValWire[], data = value(BigInt("9007199254740993"))) => ({
  ext, contractId, type, body: { v: 0, v0: { topics, data } } as const,
});
const diagnostic = (inSuccessfulContractCall: boolean, topics: xdr.ScValWire[], id: Uint8Array | null, data?: xdr.ScValWire) => ({
  inSuccessfulContractCall, event: event(2, id, topics, data),
});
const start = (id: Uint8Array, fn: string) => [symbol("fn_call"), nativeToScVal(id).toXdrObject(), symbol(fn)];
const returned = (fn: string) => [symbol("fn_return"), symbol(fn)];

test("real v4 fee bump keeps the return, recorded call, diagnostics and fee-stage events separate", () => {
  const execution = decodeSorobanExecution(xdr.TransactionMeta.fromXdr(live.result_meta_xdr, "base64"), true)!;
  assert.equal(execution.version, "v4");
  assert.equal(execution.returnValue?.type, "scvU32");
  assert.equal(execution.events.length, 0);
  assert.equal(execution.transactionEvents.length, 2);
  assert.equal(execution.diagnostics.length, 21);
  assert.equal(execution.calls?.length, 1);
  assert.equal(execution.calls?.[0].functionName, "work");
  assert.equal(execution.calls?.[0].children.length, 0);
  const frame = execution.calls?.[0];
  assert.equal(frame?.path, "1");
  assert.deepEqual(frame?.args?.map(argument => argument.type), ["scvAddress", "scvBytes", "scvU64"]);
  assert.equal(frame?.args?.[2].toXdr("base64"), "AAAABQAAAAAAFtiA");
  assert.equal(frame?.returnValue?.toXdr("base64"), "AAAAAwAAACg=");
  assert.equal(execution.measurements.find(row => row.metric === "cpu_insn")?.value, "1013924");
  assert.equal(execution.measurements.find(row => row.metric === "ledger_read_byte")?.value, "0");
});

test("v4 keeps operation positions and exact typed storage and TTL snapshots", () => {
  const decoded = xdr.TransactionMeta.fromXdrObject({ v: 4, v4: {
    ext, txChangesBefore: [], txChangesAfter: [], events: [], diagnosticEvents: [], sorobanMeta: null,
    operations: [{ ext, events: [], changes: [] }, { ext, events: [event(1, contract, [symbol("set")])], changes: [
      { type: 3, state: entry(BigInt("9007199254740993")) },
      { type: 1, updated: entry(BigInt("9007199254740995")) },
      { type: 3, state: ttl(100) }, { type: 1, updated: ttl(200) },
      { type: 2, removed: { type: 7, contractCode: { hash: child } } },
    ] }],
  } });
  const execution = decodeSorobanExecution(decoded, true)!;
  assert.deepEqual(execution.events.map(({ operation, event }) => [operation, event.type.name]), [[2, "contract"]]);
  const [storage, lifetime, removed] = execution.changes;
  assert.deepEqual([storage.operation, storage.action, storage.key.type], [2, "updated", "contractData"]);
  assert.equal(storage.before?.data.type === "contractData" && storage.before.data.contractData.val.type === "scvU128" && storage.before.data.contractData.val.u128.lo, BigInt("9007199254740993"));
  assert.equal(storage.after?.data.type === "contractData" && storage.after.data.contractData.val.type === "scvU128" && storage.after.data.contractData.val.u128.lo, BigInt("9007199254740995"));
  assert.equal(lifetime.before?.data.type === "ttl" && lifetime.before.data.ttl.liveUntilLedgerSeq, 100);
  assert.equal(lifetime.after?.data.type === "ttl" && lifetime.after.data.ttl.liveUntilLedgerSeq, 200);
  assert.equal(removed.before, undefined);
  assert.equal(removed.after, null);
});

test("v3 failed evidence keeps diagnostic status and only pairs independently matched call frames", () => {
  const diagnostics = [
    diagnostic(false, start(contract, "root"), null),
    diagnostic(false, start(child, "nested"), contract),
    diagnostic(false, returned("nested"), child),
    diagnostic(false, returned("root"), contract),
  ];
  const legacy = (diagnosticEvents = diagnostics) => xdr.TransactionMeta.fromXdrObject({ v: 3, v3: {
    ext, txChangesBefore: [], txChangesAfter: [], operations: [{ changes: [] }],
    sorobanMeta: { ext, events: [event(1, contract, [symbol("set")])], returnValue: value(BigInt(5)), diagnosticEvents },
  } });
  const execution = decodeSorobanExecution(legacy(), false)!;
  assert.equal(execution.successful, false);
  assert.equal(execution.events[0].operation, null);
  assert.equal(execution.diagnostics.every(e => e.inSuccessfulContractCall === false), true);
  assert.equal(execution.calls?.[0].children[0].contract, StrKey.encodeContract(child));
  assert.equal(execution.calls?.[0].children[0].path, "1.1");
  assert.equal(execution.calls?.[0].children[0].args, null);
  const incomplete = decodeSorobanExecution(legacy(diagnostics.slice(0, 2)), false)!;
  assert.equal(incomplete.calls, null);
  assert.equal(incomplete.diagnostics.length, 2);
});

test("Orion call traces reconcile the transaction and preserve the canonical frame identities", () => {
  const tx = { hash: live.hash, ledger: live.ledger, created_at: live.created_at, successful: true };
  const calls = decodeSorobanExecution(xdr.TransactionMeta.fromXdr(live.result_meta_xdr, "base64"), true)!.calls!;
  const response = {
    transaction_hash: tx.hash, ledger: String(tx.ledger), created_at: tx.created_at, successful: true,
    definition_version: "1", network: "public",
    coverage: { complete: true, source: "transaction_meta_diagnostic_events", status: "measured" },
    snapshot: { id: String(tx.ledger), through_ledger: String(tx.ledger), closed_at: tx.created_at },
    root: { contract_id: calls[0].contract, function: "work", depth: 0, success: true, children: [], args: ["1152921504606846977"] },
  };
  assert.equal(admitSorobanTrace(response, tx, calls).source, "metadata");
  const fallback = admitSorobanTrace(response, tx, null);
  assert.equal(fallback.source, "orion");
  assert.equal(fallback.calls[0].path, "1");
  assert.equal(fallback.calls[0].args, null);
  assert.equal(fallback.calls[0].returnValue, undefined);
  assert.throws(() => admitSorobanTrace({ ...response, successful: false }, tx, calls), /transaction/);
  assert.throws(() => admitSorobanTrace({ ...response, root: { ...response.root, function: "other" } }, tx, calls), /metadata/);
});

test("authorization is grounded in the matching fee-bump envelope and retains exact signed arguments", () => {
  const envelope = xdr.TransactionEnvelope.fromXdr(live.envelope_xdr, "base64").toXdrObject();
  assert.equal(envelope.type, 5);
  if (envelope.type !== 5) return;
  const [operation] = envelope.feeBump.tx.innerTx.v1.tx.operations;
  assert.equal(operation.body.type, 24);
  if (operation.body.type !== 24) return;
  const amount = BigInt("9007199254740993");
  operation.body.invokeHostFunctionOp.auth = [{ credentials: { type: 0 }, rootInvocation: {
    function: { type: 0, contractFn: { contractAddress: address, functionName: xdr.ScVal.scvSymbol("work").sym, args: [value(amount)] } },
    subInvocations: [],
  } }];
  const encoded = xdr.TransactionEnvelope.fromXdrObject(envelope).toXdr("base64");
  const matching = Array.from(TransactionBuilder.fromXDR(encoded, EXPLORER_NETWORK.networkPassphrase).hash(), byte => byte.toString(16).padStart(2, "0")).join("");
  assert.equal(decodeSorobanAuthorization(encoded, live.hash), null);
  const evidence = decodeSorobanAuthorization(encoded, matching)!;
  assert.equal(evidence.entries[0].operation, 1);
  assert.equal(evidence.entries[0].entry.credentials.type, "sorobanCredentialsSourceAccount");
  const scope = evidence.entries[0].entry.rootInvocation.function;
  assert.equal(scope.type, "sorobanAuthorizedFunctionTypeContractFn");
  if (scope.type === "sorobanAuthorizedFunctionTypeContractFn") {
    const exact = scope.contractFn.args[0];
    assert.equal(exact.type === "scvU128" && exact.u128.lo, amount);
  }
});

test("older or absent metadata is distinguished from an observed empty execution", () => {
  assert.equal(decodeSorobanExecution(null, false), null);
  assert.equal(decodeSorobanExecution(xdr.TransactionMeta.fromXdrObject({ v: 0, operations: [] }), true), null);
  const observed = decodeSorobanExecution(xdr.TransactionMeta.fromXdrObject({ v: 4, v4: {
    ext, txChangesBefore: [], txChangesAfter: [], events: [], diagnosticEvents: [], operations: [],
    sorobanMeta: { ext, returnValue: null },
  } }), true)!;
  assert.equal(observed.returnValue, null);
  assert.deepEqual(observed.events, []);
  assert.equal(observed.calls, null);
});

test("host measurements accept only unique host-scoped unsigned values", () => {
  const metrics = (name: string) => [symbol("core_metrics"), symbol(name)];
  const uint = (n: bigint) => nativeToScVal(n, { type: "u64" }).toXdrObject();
  const decoded = xdr.TransactionMeta.fromXdrObject({ v: 4, v4: {
    ext, txChangesBefore: [], txChangesAfter: [], events: [], operations: [], sorobanMeta: null,
    diagnosticEvents: [
      diagnostic(false, metrics("cpu_insn"), null, uint(BigInt(1))),
      diagnostic(false, metrics("cpu_insn"), null, uint(BigInt(2))),
      diagnostic(false, metrics("mem_byte"), null, uint(BigInt("9007199254740993"))),
      diagnostic(false, metrics("ledger_read_byte"), contract, uint(BigInt(0))),
      diagnostic(false, metrics("ledger_write_byte"), null, value(BigInt(10))),
    ],
  } });
  const execution = decodeSorobanExecution(decoded, false)!;
  assert.deepEqual(execution.measurements.map(row => [row.metric, row.value]), [["mem_byte", "9007199254740993"]]);
  assert.equal(execution.diagnostics.length, 5);
});

// A failed call's diagnostics: the raise, the escalations that repeat it, a log, and the host's verdict.
const raised = (type: number, code: number) => ({ type: 2, error: type === 0 ? { type: 0, contractCode: code } : { type, code } }) as xdr.ScValWire;
const text = (value: string) => nativeToScVal(value).toXdrObject();
const failedMeta = (diagnosticEvents: ReturnType<typeof diagnostic>[]) => xdr.TransactionMeta.fromXdrObject({ v: 4, v4: {
  ext, txChangesBefore: [], txChangesAfter: [], events: [], diagnosticEvents, sorobanMeta: null, operations: [{ ext, events: [], changes: [] }],
} });

test("a recorded contract error names the error, the raising contract, its function and its message", () => {
  const recorded = JSON.parse(readFileSync(new URL("./fixtures/soroban-contract-error.json", import.meta.url), "utf8"));
  assert.deepEqual(sorobanFailure(xdr.TransactionMeta.fromXdr(recorded.result_meta_xdr, "base64")), {
    kind: "Contract", code: "#2", contract: "CD5D72H4BGH5UNXUOPGCTK4WK5OJFJIK5UQLE4L3JLAPRUQYOACNFAVG",
    functionName: "t", message: "failing with contract error", args: ["2"],
  });
});

test("an error raised in a nested call is attributed to the callee, past escalations and logs", () => {
  const error = raised(0, 7);
  const meta = failedMeta([
    diagnostic(false, start(contract, "swap"), null),
    diagnostic(false, start(child, "transfer"), contract),
    diagnostic(false, [symbol("error"), error], child, nativeToScVal(["insufficient balance", nativeToScVal(5, { type: "u32" })]).toXdrObject()),
    diagnostic(false, [symbol("error"), error], contract, text("escalating error to VM trap from failed host function call: call")),
    diagnostic(false, [symbol("log")], null, text("VM call trapped")),
    diagnostic(false, [symbol("host_fn_failed"), error], null, text("host function failed")),
  ]);
  assert.deepEqual(sorobanFailure(meta), {
    kind: "Contract", code: "#7", contract: StrKey.encodeContract(Buffer.from(child)), functionName: "transfer",
    message: "insufficient balance", args: ["5"],
  });
});

test("a host error names its kind and code, and the innermost open call when no contract raised it", () => {
  const meta = failedMeta([
    diagnostic(false, start(contract, "swap"), null),
    diagnostic(false, start(child, "transfer"), contract),
    diagnostic(false, returned("transfer"), child, value(BigInt(1))),
    diagnostic(false, [symbol("error"), raised(9, 6)], null, text("failed account authentication")),
    diagnostic(false, [symbol("host_fn_failed"), raised(9, 6)], null, text("host function failed")),
  ]);
  assert.deepEqual(sorobanFailure(meta), {
    kind: "Auth", code: "InvalidAction", contract: null, functionName: "swap", message: "failed account authentication", args: [],
  });
});

test("a different earlier error is not taken for the one that ended the call", () => {
  const meta = failedMeta([
    diagnostic(false, start(contract, "swap"), null),
    diagnostic(false, [symbol("error"), raised(0, 1)], contract, text("handled")),
    diagnostic(false, [symbol("error"), raised(8, 5)], null, text("value out of range")),
    diagnostic(false, [symbol("host_fn_failed"), raised(8, 5)], null, text("host function failed")),
  ]);
  const failure = sorobanFailure(meta);
  assert.equal(failure?.kind, "Value");
  assert.equal(failure?.code, "ExceededLimit");
  assert.equal(failure?.message, "value out of range");
});

test("metadata without a diagnostic error yields no contract failure", () => {
  assert.equal(sorobanFailure(null), null);
  assert.equal(sorobanFailure(failedMeta([])), null);
  assert.equal(sorobanFailure(failedMeta([diagnostic(true, start(contract, "swap"), null), diagnostic(true, returned("swap"), contract, value(BigInt(1)))])), null);
  assert.equal(sorobanFailure(xdr.TransactionMeta.fromXdr(live.result_meta_xdr, "base64")), null);
});
