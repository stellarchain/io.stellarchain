import { scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { StrKey } from "./strkey";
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

const ERROR_KINDS = ["Contract", "WasmVm", "Context", "Storage", "Object", "Crypto", "Events", "Budget", "Value", "Auth"] as const;
const ERROR_CODES = ["ArithDomain", "IndexBounds", "InvalidInput", "MissingValue", "ExistingValue", "ExceededLimit", "InvalidAction", "InternalError", "UnexpectedType", "UnexpectedSize"] as const;
export type SorobanErrorKind = (typeof ERROR_KINDS)[number];

export interface SorobanFailure {
  /** The host error's family. `Contract` carries a code the contract itself defines. */
  kind: SorobanErrorKind;
  /** `#2` for a contract's own code, otherwise the host's code name, such as `InvalidAction`. */
  code: string;
  /** The contract executing when the error was raised, when the event names one. */
  contract: string | null;
  /** The innermost open call in that contract, when the call trace shows it. */
  functionName: string | null;
  /** The host's message, verbatim. */
  message: string | null;
  /** The message's arguments, briefly rendered. */
  args: string[];
}

function errorWire(value: xdr.ScVal | undefined): { type: number; contractCode?: number; code?: number } | null {
  return value?.type === "scvError" ? (value.error.toXdrObject() as { type: number; contractCode?: number; code?: number }) : null;
}

function briefValue(value: xdr.ScVal): string {
  try {
    const native: unknown = scValToNative(value);
    if (native instanceof Uint8Array) return "0x" + Array.from(native.slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("") + (native.length > 16 ? "…" : "");
    if (typeof native === "string") return native.length > 80 ? native.slice(0, 79) + "…" : native;
    if (typeof native !== "object" || native === null) return String(native);
    const text = JSON.stringify(native, (_, entry) => (typeof entry === "bigint" ? String(entry) : entry));
    return text.length > 80 ? text.slice(0, 79) + "…" : text;
  } catch {
    return value.type;
  }
}

/**
 * The error that ended a failed invocation, from the host's diagnostic events:
 * the error `host_fn_failed` carries, traced back through the run of
 * escalations to the event that first raised it, with the call open there.
 * Null when the metadata records no such error.
 */
export function sorobanFailure(meta: xdr.TransactionMeta | null): SorobanFailure | null {
  if (!meta || (meta.type !== "v3" && meta.type !== "v4")) return null;
  const events = (meta.type === "v3" ? meta.value.sorobanMeta?.diagnosticEvents ?? [] : meta.value.diagnosticEvents)
    .map(({ event }) => event).filter(event => event.type.name === "diagnostic");
  const marker = (index: number) => symbol(events[index].body.value.topics[0]);
  const errorAt = (index: number) => ["error", "host_fn_failed"].includes(marker(index) ?? "") ? errorWire(events[index].body.value.topics[1]) : null;
  let last = events.length - 1;
  while (last >= 0 && !errorAt(last)) last--;
  if (last < 0) return null;
  const wire = errorAt(last)!, same = JSON.stringify(wire), kind = ERROR_KINDS[wire.type];
  if (!kind) return null;
  // Walk back to the first raise: escalations repeat the error and logs may
  // sit between them; a call boundary or a different error ends the run.
  let origin = last;
  for (let index = last - 1; index >= 0; index--) {
    if (marker(index) === "fn_call" || marker(index) === "fn_return") break;
    const error = errorAt(index);
    if (!error) continue;
    if (JSON.stringify(error) !== same) break;
    origin = index;
  }
  // A run of only `host_fn_failed` still names the error, without a message.
  const raised = events[origin];
  const contract = raised.contractId ? StrKey.encodeContract(raised.contractId.toXdrObject()) : null;
  const open: { contract: string; functionName: string }[] = [];
  for (let index = 0; index < origin; index++) {
    const { topics } = events[index].body.value;
    if (marker(index) === "fn_call") {
      const functionName = symbol(topics[2]);
      const bytes = topics[1]?.type === "scvBytes" ? scValToNative(topics[1]) : null;
      if (functionName && bytes instanceof Uint8Array && bytes.length === 32) open.push({ contract: StrKey.encodeContract(bytes), functionName });
    } else if (marker(index) === "fn_return" && open.at(-1)?.functionName === symbol(topics[1])) open.pop();
  }
  const frame = [...open].reverse().find(call => !contract || call.contract === contract);
  const { data } = raised.body.value;
  const parts = marker(origin) !== "error" ? [] : data.type === "scvVec" ? data.vec ?? [] : [data];
  const message = parts[0]?.type === "scvString" ? briefValue(parts[0]) : null;
  return {
    kind,
    code: wire.type === 0 ? `#${wire.contractCode}` : ERROR_CODES[wire.code ?? -1] ?? String(wire.code),
    contract,
    functionName: frame?.functionName ?? null,
    message,
    args: parts.slice(message === null ? 0 : 1).filter(part => part.type !== "scvVoid").map(briefValue).slice(0, 4),
  };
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
