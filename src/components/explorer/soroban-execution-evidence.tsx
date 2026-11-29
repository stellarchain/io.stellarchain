"use client";

import { StrKey, xdr } from "@stellar/stellar-sdk/base";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { decodeSorobanExecution, type SorobanExecution, type StorageChange } from "@/lib/soroban-execution";
import { decodeOperationValue } from "@/lib/transaction-evidence";
import { Address } from "./address";
import { DecodedOperationValue } from "./operation-field-value";

const PAGE_SIZE = 12;
const stageLabels: Record<xdr.TransactionEvent["stage"]["name"], string> = {
  transactionEventStageBeforeAllTxs: "Before all transaction operations",
  transactionEventStageAfterTx: "After this transaction",
  transactionEventStageAfterAllTxs: "After all transaction operations",
};

function Value({ value }: { value: xdr.ScVal }) {
  const decoded = useMemo(() => decodeOperationValue(value.toXdr("base64")), [value]);
  return <DecodedOperationValue value={decoded} />;
}

function EvidenceList<T>({ title, items, children }: { title: string; items: T[]; children: (item: T, index: number) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const start = page * PAGE_SIZE;
  return (
    <details className="min-w-0 rounded-lg border border-split" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer rounded-lg px-3 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {title} ({items.length})
      </summary>
      {open && (
        <>
          <ol start={start + 1} className="divide-y divide-split border-t border-split">
            {items.slice(start, start + PAGE_SIZE).map((item, index) => <li className="min-w-0 p-3" key={start + index}>{children(item, start + index)}</li>)}
          </ol>
          {items.length > PAGE_SIZE && (
            <div className="flex flex-wrap items-center gap-2 border-t border-split p-3 text-xs">
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous {title.toLowerCase()}</Button>
              <span aria-live="polite">{start + 1}–{Math.min(start + PAGE_SIZE, items.length)} of {items.length}</span>
              <Button size="sm" variant="outline" disabled={start + PAGE_SIZE >= items.length} onClick={() => setPage(page + 1)}>Next {title.toLowerCase()}</Button>
            </div>
          )}
        </>
      )}
    </details>
  );
}

function EventBody({ event }: { event: xdr.ContractEvent }) {
  const { topics, data } = event.body.value;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-secondary">
        <code>{event.type.name}</code>
        {event.contractId && <Address id={StrKey.encodeContract(event.contractId.toXdrObject())} />}
      </div>
      {topics.length > 0 && <ol className="flex min-w-0 flex-wrap gap-2" aria-label="Ordered event topics">{topics.map((topic, index) => <li className="min-w-0" key={index}><Value value={topic} /></li>)}</ol>}
      <div className="flex min-w-0 flex-col gap-1"><span className="text-xs text-secondary">Data</span><Value value={data} /></div>
    </div>
  );
}

function Calls({ calls, depth = 0 }: { calls: NonNullable<SorobanExecution["calls"]>; depth?: number }) {
  return (
    <ol className={depth < 4 ? "flex min-w-0 flex-col gap-2 border-l border-split pl-3" : "flex min-w-0 flex-col gap-2"}>
      {calls.map((call, index) => (
        <li className="flex min-w-0 flex-col gap-1" key={index}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <code className="break-all">{call.functionName}()</code>
            <Address id={call.contract} />
            <span className="text-xs text-secondary">Depth {depth}</span>
          </div>
          {call.returnValue && <Value value={call.returnValue} />}
          {call.children.length > 0 && <Calls calls={call.children} depth={depth + 1} />}
        </li>
      ))}
    </ol>
  );
}

function Snapshot({ entry }: { entry: StorageChange["before"] }) {
  if (entry === undefined) return <span className="text-secondary">Unavailable</span>;
  if (entry === null) return <span className="text-secondary">Absent</span>;
  const { data } = entry;
  if (data.type === "contractData") return <Value value={data.contractData.val} />;
  if (data.type === "ttl") return <code>Live until ledger {data.ttl.liveUntilLedgerSeq}</code>;
  if (data.type === "contractCode") return <code>{data.contractCode.code.length} bytes</code>;
  return null;
}

function StorageKey({ entryKey }: { entryKey: StorageChange["key"] }) {
  if (entryKey.type === "contractData") {
    const key = entryKey.contractData;
    return <div className="flex min-w-0 flex-wrap items-center gap-2"><Value value={xdr.ScVal.scvAddress(key.contract)} /><span>{key.durability.name}</span><Value value={key.key} /></div>;
  }
  if (entryKey.type === "ttl") return <code className="break-all">TTL key hash {entryKey.ttl.keyHash.toString()}</code>;
  if (entryKey.type === "contractCode") return <code className="break-all">WASM hash {entryKey.contractCode.hash.toString()}</code>;
  return null;
}

export function SorobanExecutionEvidence({ meta, successful, operationCount, operationRows }: {
  meta: xdr.TransactionMeta | null;
  successful: boolean;
  operationCount: number;
  operationRows: readonly { op: { id: string }; position: number | undefined }[];
}) {
  const evidence = useMemo(() => decodeSorobanExecution(meta, successful), [meta, successful]);
  const [showCalls, setShowCalls] = useState(false);
  if (!evidence) return <p role="status" className="text-sm text-secondary">Execution metadata is unavailable for this transaction.</p>;
  const hasAlignedOperations = evidence.operationCount === operationCount;
  const operationIds = new Map<number, string>();
  for (const { op, position } of operationRows) {
    if (position !== undefined) operationIds.set(position, op.id);
  }

  function operationLabel(position: number | null) {
    if (!position) return "Transaction-scoped event";
    if (!hasAlignedOperations) return `Metadata operation ${position}`;
    const id = operationIds.get(position);
    return id
      ? <Link href={`/operations/${id}`} prefetch={false} className="text-ios-blue underline">Operation {position}</Link>
      : `Operation ${position}`;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      <p className="text-xs text-secondary">Transaction metadata {evidence.version}</p>
      {!successful && <p className="text-sm text-secondary">Transaction failed. Operation changes rolled back. Transaction-level records and diagnostics describe the recorded execution.</p>}
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">Metadata return value</h3>
        {evidence.returnValue ? <Value value={evidence.returnValue} /> : <p className="text-secondary">Return value unavailable in this metadata.</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">Host operation measurements</h3>
        {evidence.measurements.length > 0 ? (
          <dl className="grid min-w-0 gap-2 rounded-lg border border-split p-3 sm:grid-cols-2 lg:grid-cols-4">
            {evidence.measurements.map(({ metric, label, value }) => <div className="min-w-0" key={metric}><dt className="text-xs text-secondary">{label}</dt><dd><code className="break-all">{value}</code></dd></div>)}
          </dl>
        ) : <p className="text-secondary">Host operation measurements unavailable in this metadata.</p>}
      </div>
      {evidence.calls ? (
        <details className="min-w-0 rounded-lg border border-split" onToggle={event => setShowCalls(event.currentTarget.open)}>
          <summary className="cursor-pointer rounded-lg px-3 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">Recorded calls</summary>
          {showCalls && <div className="min-w-0 border-t border-split p-3"><Calls calls={evidence.calls} /></div>}
        </details>
      ) : <p className="text-secondary">A matched call trace is unavailable in this metadata.</p>}
      {evidence.events.length > 0 ? (
        <EvidenceList title={successful ? "Committed operation events" : "Recorded operation events"} items={evidence.events}>
          {({ operation, event }) => <><h3 className="mb-1 font-medium">{operationLabel(operation)}</h3><EventBody event={event} /></>}
        </EvidenceList>
      ) : <p className="text-secondary">No operation events in the returned metadata.</p>}
      {evidence.transactionEvents.length > 0 && (
        <EvidenceList title="Transaction events" items={evidence.transactionEvents}>
          {({ stage, event }) => <><h3 className="mb-1 font-medium">{stageLabels[stage.name]}</h3><EventBody event={event} /></>}
        </EvidenceList>
      )}
      {evidence.diagnostics.length > 0 ? (
        <EvidenceList title="Diagnostic events" items={evidence.diagnostics}>
          {({ event, inSuccessfulContractCall }, index) => (
            <>
              <h3 className="font-medium">Diagnostic {index + 1}</h3>
              <p className="mb-1 text-xs text-secondary">Successful contract call flag · {String(inSuccessfulContractCall)}</p>
              <EventBody event={event} />
            </>
          )}
        </EvidenceList>
      ) : <p className="text-secondary">No diagnostic events in the returned metadata.</p>}
      {evidence.changes.length > 0 ? (
        <EvidenceList title="Recorded storage and TTL changes" items={evidence.changes}>
          {change => (
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                <span className="capitalize">{change.action}</span>
                <span className="text-xs text-secondary">{change.phase === "operation" ? operationLabel(change.operation) : change.phase === "before" ? "Transaction changes before operations" : "Transaction changes after operations"}</span>
              </div>
              <StorageKey entryKey={change.key} />
              <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
                <div className="min-w-0"><dt className="text-xs text-secondary">Before</dt><dd><Snapshot entry={change.before} /></dd></div>
                <div className="min-w-0"><dt className="text-xs text-secondary">After</dt><dd><Snapshot entry={change.after} /></dd></div>
              </dl>
            </div>
          )}
        </EvidenceList>
      ) : <p className="text-secondary">No storage or TTL changes in the returned metadata.</p>}
    </div>
  );
}
