import { scValToNative, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { parseTransactionInvocationTrace } from "./contract-relations";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { sameRecordedChainTime } from "./recorded-chain-time";
import { isTransactionHash } from "./transaction-identity";

export interface RecordedCall {
  path: string;
  contract: string;
  functionName: string;
  args: readonly xdr.ScVal[] | null;
  returnValue?: xdr.ScVal;
  children: RecordedCall[];
}

const MAX_CALL_FRAMES = 512;
const MAX_ENVELOPE_LENGTH = 1_048_576;

const hostMetricNames = {
  cpu_insn: "CPU instructions",
  mem_byte: "Memory bytes",
  ledger_read_byte: "Ledger read bytes",
  ledger_write_byte: "Ledger write bytes",
  read_entry: "Entries read",
  write_entry: "Entries written",
  emit_event: "Emitted events",
  emit_event_byte: "Event and return bytes",
} as const;
type HostMetric = keyof typeof hostMetricNames;

export interface StorageChange {
  operation: number | null;
  phase: "before" | "operation" | "after";
  key: xdr.LedgerKey;
  action: "created" | "updated" | "removed" | "restored";
  /** null is explicitly absent, undefined is missing from metadata. */
  before: xdr.LedgerEntry | null | undefined;
  after: xdr.LedgerEntry | null;
}

export interface SorobanExecution {
  version: "v3" | "v4";
  successful: boolean;
  operationCount: number;
  returnValue: xdr.ScVal | null;
  events: { operation: number | null; event: xdr.ContractEvent }[];
  transactionEvents: xdr.TransactionEvent[];
  diagnostics: xdr.DiagnosticEvent[];
  measurements: { metric: HostMetric; label: string; value: string }[];
  calls: RecordedCall[] | null;
  changes: StorageChange[];
}

function entryKey(data: xdr.LedgerEntryData): xdr.LedgerKey | null {
  switch (data.type) {
    case "contractData": return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData(data.contractData));
    case "contractCode": return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode(data.contractCode));
    case "ttl": return xdr.LedgerKey.ttl(new xdr.LedgerKeyTtl(data.ttl));
    default: return null;
  }
}

function storageChanges(meta: xdr.TransactionMetaV3 | xdr.TransactionMetaV4) {
  const snapshots = new Map<string, xdr.LedgerEntry | null>();
  const records: StorageChange[] = [];
  function read(changes: xdr.LedgerEntryChange[], phase: StorageChange["phase"], operation: number | null = null) {
    for (const change of changes) {
      const after = change.type === "ledgerEntryRemoved" ? null : change.value;
      const key = change.type === "ledgerEntryRemoved" ? change.removed : entryKey(change.value.data);
      if (!key || (key.type !== "contractData" && key.type !== "contractCode" && key.type !== "ttl")) continue;
      const id = key.toXdr("base64");
      if (change.type !== "ledgerEntryState") {
        const action = change.type === "ledgerEntryCreated" ? "created"
          : change.type === "ledgerEntryRestored" ? "restored"
            : change.type === "ledgerEntryRemoved" ? "removed" : "updated";
        records.push({ operation, phase, key, action, before: action === "created" ? null : snapshots.get(id), after });
      }
      snapshots.set(id, after);
    }
  }
  read(meta.txChangesBefore, "before");
  meta.operations.forEach((operation, index) => read(operation.changes, "operation", index + 1));
  read(meta.txChangesAfter, "after");
  return records;
}

function symbol(value: xdr.ScVal | undefined) {
  return value?.type === "scvSymbol" ? value.sym.toString() : null;
}

function hostMeasurements(events: xdr.DiagnosticEvent[]): SorobanExecution["measurements"] {
  const values = new Map<HostMetric, string | null>();
  for (const { event } of events) {
    const { topics, data } = event.body.value;
    if (event.type.name !== "diagnostic" || event.contractId || topics.length !== 2 || symbol(topics[0]) !== "core_metrics" || data.type !== "scvU64") continue;
    const name = symbol(topics[1]);
    if (!name || !Object.hasOwn(hostMetricNames, name)) continue;
    const metric = name as HostMetric;
    // Transaction-wide diagnostics do not attribute duplicate measurements to operations.
    values.set(metric, values.has(metric) ? null : String(data.u64));
  }
  return (Object.keys(hostMetricNames) as HostMetric[]).flatMap(metric => {
    const value = values.get(metric);
    return value == null ? [] : [{ metric, label: hostMetricNames[metric], value }];
  });
}

/** Core emits a typed fn_call before entering and a typed fn_return on return. */
function recordedCalls(events: xdr.DiagnosticEvent[]) {
  const calls: RecordedCall[] = [];
  const stack: RecordedCall[] = [];
  let frameCount = 0;
  for (const { event } of events) {
    if (event.type.name !== "diagnostic") continue;
    const { topics, data } = event.body.value;
    const marker = symbol(topics[0]);
    if (marker !== "fn_call" && marker !== "fn_return") continue;
    const sender = event.contractId ? StrKey.encodeContract(event.contractId.toXdrObject()) : null;
    const caller = stack.at(-1);
    if (marker === "fn_call") {
      const functionName = symbol(topics[2]);
      if (topics.length !== 3 || !functionName || topics[1]?.type !== "scvBytes" || sender !== (caller?.contract ?? null) || stack.length >= 64 || ++frameCount > MAX_CALL_FRAMES) return null;
      const bytes = scValToNative(topics[1]);
      if (!(bytes instanceof Uint8Array) || bytes.length !== 32) return null;
      const siblings = caller?.children ?? calls;
      const path = (caller ? caller.path + "." : "") + (siblings.length + 1);
      const call = { path, contract: StrKey.encodeContract(bytes), functionName, args: data.type === "scvVec" ? data.vec : null, children: [] };
      siblings.push(call);
      stack.push(call);
    } else {
      if (topics.length !== 2 || !caller || sender !== caller.contract || symbol(topics[1]) !== caller.functionName) return null;
      caller.returnValue = data;
      stack.pop();
    }
  }
  // A partial or ambiguous trace remains available as individual diagnostics.
  return calls.length && !stack.length ? calls : null;
}

export function listSorobanFrames(calls: readonly RecordedCall[]): RecordedCall[] {
  return calls.flatMap(call => [call, ...listSorobanFrames(call.children)]);
}

export function admitSorobanTrace(
  value: unknown,
  transaction: { hash: string; ledger: number; created_at: string; successful: boolean },
  metadataCalls: readonly RecordedCall[] | null,
) {
  const trace = parseTransactionInvocationTrace(value, transaction.hash);
  if (trace.ledger !== transaction.ledger || trace.successful !== transaction.successful ||
      !sameRecordedChainTime(trace.time, transaction.created_at)) throw Error("Orion's call trace did not match the transaction.");
  if (metadataCalls) {
    const expected = listSorobanFrames(metadataCalls);
    if (expected.length !== trace.frames.length || trace.frames.some((frame, index) =>
      frame.path !== expected[index].path || frame.contract !== expected[index].contract || frame.functionName !== expected[index].functionName
    )) throw Error("Orion's call order conflicts with the transaction metadata.");
    return { source: "metadata" as const, calls: metadataCalls };
  }

  // Orion's decoded JSON does not preserve all SCVal discriminants. Use its
  // witnessed ordering while reserving typed arguments and returns for XDR.
  const calls: RecordedCall[] = [];
  const byPath = new Map<string, RecordedCall>();
  for (const { path, contract, functionName } of trace.frames) {
    const call: RecordedCall = { path, contract, functionName, args: null, children: [] };
    const parent = byPath.get(path.slice(0, path.lastIndexOf(".")));
    (parent?.children ?? calls).push(call);
    byPath.set(path, call);
  }
  return { source: "orion" as const, calls };
}

/** Verify this network's outer envelope identity before reading authorization. */
export function decodeSorobanAuthorization(envelopeXdr: unknown, outerHash: string) {
  if (typeof envelopeXdr !== "string" || envelopeXdr.length > MAX_ENVELOPE_LENGTH || !isTransactionHash(outerHash)) return null;
  try {
    const envelope = TransactionBuilder.fromXDR(envelopeXdr, EXPLORER_NETWORK.networkPassphrase);
    const actual = Array.from(envelope.hash(), byte => byte.toString(16).padStart(2, "0")).join("");
    if (actual !== outerHash.toLowerCase()) return null;
    const transaction = "innerTransaction" in envelope ? envelope.innerTransaction : envelope;
    const entries = transaction.tx.operations.flatMap(({ body }, index) => body.type === "invokeHostFunction"
      ? body.value.auth.map(entry => ({ operation: index + 1, entry }))
      : []);
    return { entries: entries.slice(0, MAX_CALL_FRAMES), complete: entries.length <= MAX_CALL_FRAMES };
  } catch {
    return null;
  }
}

export function decodeSorobanExecution(meta: xdr.TransactionMeta | null, successful: boolean): SorobanExecution | null {
  if (!meta || (meta.type !== "v3" && meta.type !== "v4")) return null;
  const { sorobanMeta, operations } = meta.value;
  const events = meta.type === "v3"
    ? (meta.value.sorobanMeta?.events ?? []).map(event => ({ operation: null, event }))
    : meta.value.operations.flatMap(({ events }, index) => events.map(event => ({ operation: index + 1, event })));
  const diagnostics = meta.type === "v3" ? meta.value.sorobanMeta?.diagnosticEvents ?? [] : meta.value.diagnosticEvents;
  return {
    version: meta.type,
    successful,
    operationCount: operations.length,
    returnValue: sorobanMeta?.returnValue ?? null,
    events,
    transactionEvents: meta.type === "v4" ? meta.value.events : [],
    diagnostics,
    measurements: hostMeasurements(diagnostics),
    calls: recordedCalls(diagnostics),
    changes: storageChanges(meta.value),
  };
}
