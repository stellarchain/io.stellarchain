import { scValToNative, StrKey, xdr } from "@stellar/stellar-sdk/base";

interface RecordedCall {
  contract: string;
  functionName: string;
  returnValue?: xdr.ScVal;
  children: RecordedCall[];
}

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
  for (const { event } of events) {
    if (event.type.name !== "diagnostic") continue;
    const { topics, data } = event.body.value;
    const marker = symbol(topics[0]);
    if (marker !== "fn_call" && marker !== "fn_return") continue;
    const sender = event.contractId ? StrKey.encodeContract(event.contractId.toXdrObject()) : null;
    const caller = stack.at(-1);
    if (marker === "fn_call") {
      const functionName = symbol(topics[2]);
      if (topics.length !== 3 || !functionName || topics[1]?.type !== "scvBytes" || sender !== (caller?.contract ?? null) || stack.length >= 64) return null;
      const bytes = scValToNative(topics[1]);
      if (!(bytes instanceof Uint8Array) || bytes.length !== 32) return null;
      const call = { contract: StrKey.encodeContract(bytes), functionName, children: [] };
      (caller?.children ?? calls).push(call);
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
