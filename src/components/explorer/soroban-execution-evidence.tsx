"use client";

import { Address as StellarAddress, xdr } from "@stellar/stellar-sdk/base";
import { StrKey } from "@/lib/strkey";
import Link from "next/link";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { transactionInvocationTracePath } from "@/lib/contract-relations";
import { admitSorobanTrace, decodeSorobanAuthorization, decodeSorobanExecution, listSorobanFrames, type RecordedCall, type StorageChange } from "@/lib/soroban-execution";
import type { Movement } from "@/lib/transaction-evidence";
import { decodeOperationValue } from "@/lib/transaction-xdr";
import { cn } from "@/lib/utils";
import { useAccountQuery } from "./account-query";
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

function EvidenceList<T>({ title, items, children, initiallyOpen = false }: { title: string; items: readonly T[]; children: (item: T, index: number) => ReactNode; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [page, setPage] = useState(0);
  const start = page * PAGE_SIZE;
  return (
    <details className="min-w-0 rounded-lg border border-split" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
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

function Calls({ calls, href, selected, depth = 0 }: {
  calls: readonly RecordedCall[];
  href: (path: string) => string;
  selected: string | undefined;
  depth?: number;
}) {
  return (
    <ol aria-label={depth === 0 ? "Call frames" : undefined} className={cn("flex min-w-0 flex-col gap-1", depth > 0 && depth < 5 && "border-l border-split pl-3")}>
      {calls.map(call => (
        <li className="flex min-w-0 flex-col gap-1" key={call.path}>
          <Link href={href(call.path)} scroll={false} prefetch={false} aria-current={selected === call.path ? true : undefined}
            className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-2 py-1 outline-none hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-fill-tertiary">
            <span className="text-xs break-all text-secondary tabular">{call.path}</span>
            <code className="break-all">{call.functionName}()</code>
            <span title={call.contract} className="min-w-0 truncate text-xs text-secondary">{call.contract.slice(0, 6)}…{call.contract.slice(-4)}</span>
          </Link>
          {call.children.length > 0 && <Calls calls={call.children} href={href} selected={selected} depth={depth + 1} />}
        </li>
      ))}
    </ol>
  );
}

function CallArguments({ args }: { args: readonly xdr.ScVal[] | null }) {
  return args?.length ? (
    <EvidenceList title="Ordered arguments" items={args} initiallyOpen>
      {(argument, index) => <><p className="mb-1 text-xs font-medium text-secondary">Argument {index + 1}</p><Value value={argument} /></>}
    </EvidenceList>
  ) : <p className="text-xs text-secondary">{args ? "This call has no arguments." : "Typed arguments are unavailable."}</p>;
}

function SelectedCall({ frame }: { frame: RecordedCall }) {
  return (
    <section aria-label={`Call frame ${frame.path}`} className="flex min-w-0 flex-col gap-3 rounded-xl border border-split bg-fill-quaternary p-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 className="font-medium break-all"><code>{frame.functionName}()</code></h3>
        <Address id={frame.contract} />
      </div>
      <CallArguments args={frame.args} />
      <div className="flex min-w-0 flex-col gap-1">
        <h4 className="font-medium">Frame return value</h4>
        {frame.returnValue ? <Value value={frame.returnValue} /> : <p className="text-xs text-secondary">Typed return value unavailable.</p>}
      </div>
    </section>
  );
}

function authorizationIdentity(credentials: xdr.SorobanCredentials) {
  switch (credentials.type) {
    case "sorobanCredentialsSourceAccount": return null;
    case "sorobanCredentialsAddressWithDelegates": return credentials.value.addressCredentials;
    default: return credentials.value;
  }
}

function AuthorizedCall({ invocation }: { invocation: xdr.SorobanAuthorizedInvocation }) {
  const fn = invocation.function;
  return fn.type === "sorobanAuthorizedFunctionTypeContractFn" ? (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <code className="break-all">{fn.contractFn.functionName.toString()}()</code>
        <Address id={StellarAddress.fromScAddress(fn.contractFn.contractAddress).toString()} />
      </div>
      <CallArguments args={fn.contractFn.args} />
    </div>
  ) : <code className="break-all">{fn.type === "sorobanAuthorizedFunctionTypeCreateContractHostFn" ? "Create contract" : "Create contract with constructor"}</code>;
}

function AuthorizationTree({ root }: { root: xdr.SorobanAuthorizedInvocation }) {
  const { frames, complete } = useMemo(() => {
    const frames: { invocation: xdr.SorobanAuthorizedInvocation; path: string }[] = [];
    let complete = true;
    function visit(invocation: xdr.SorobanAuthorizedInvocation, path: string, depth: number) {
      if (frames.length >= 128 || depth >= 32) { complete = false; return; }
      frames.push({ invocation, path });
      for (const [index, child] of invocation.subInvocations.entries()) {
        if (frames.length >= 128) { complete = false; break; }
        visit(child, `${path}.${index + 1}`, depth + 1);
      }
    }
    visit(root, "1", 0);
    return { frames, complete };
  }, [root]);
  return (
    <>
      <EvidenceList title="Authorized invocations" items={frames}>
        {({ invocation, path }) => <><p className="mb-1 text-xs text-secondary">Authorization scope {path}</p><AuthorizedCall invocation={invocation} /></>}
      </EvidenceList>
      {!complete && <p className="text-xs text-secondary">Long authorization tree. The envelope XDR retains the full evidence.</p>}
    </>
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

export function SorobanExecutionEvidence({ transaction, meta, operationRows, movements, completeOperations }: {
  transaction: { hash: string; ledger: number; created_at: string; successful: boolean; operation_count: number; envelope_xdr?: string };
  meta: xdr.TransactionMeta | null;
  operationRows: readonly { op: { id: string }; position: number | undefined }[];
  movements: readonly Movement[];
  completeOperations: boolean;
}) {
  const { hash, successful, operation_count: operationCount, envelope_xdr } = transaction;
  const { params, href } = useAccountQuery();
  const requestedFrame = params.get("frame");
  const [showCalls, setShowCalls] = useState(requestedFrame !== null);
  const evidence = useMemo(() => decodeSorobanExecution(meta, successful), [meta, successful]);
  const authorization = useMemo(() => decodeSorobanAuthorization(envelope_xdr, hash), [envelope_xdr, hash]);
  const tracePath = transactionInvocationTracePath(hash);
  const loadTrace = useCallback((fresh: boolean) => cachedRead(tracePath, fresh, value =>
    admitSorobanTrace(value, transaction, evidence?.calls ?? null)
  ), [tracePath, transaction, evidence]);
  const trace = useExplorerQuery(showCalls ? tracePath : null, loadTrace, { refreshInterval: 0 });
  const calls = evidence?.calls ?? trace.data?.calls;
  const selectedFrame = requestedFrame && calls ? listSorobanFrames(calls).find(call => call.path === requestedFrame) : undefined;
  const hasAlignedOperations = evidence?.operationCount === operationCount;
  const operationIds = new Map<number, string>();
  for (const { op, position } of operationRows) {
    if (position !== undefined) operationIds.set(position, op.id);
  }

  function operationLabel(position: number | null, fromEnvelope = false) {
    if (!position) return "Transaction-scoped event";
    if (!fromEnvelope && !hasAlignedOperations) return `Metadata operation ${position}`;
    const id = operationIds.get(position);
    return id
      ? <Link href={`/operations/${id}`} prefetch={false} className="text-ios-blue underline">Operation {position}</Link>
      : `Operation ${position}`;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      {evidence && <p className="text-xs text-secondary">Transaction metadata {evidence.version}</p>}
      {!successful && <p className="text-sm text-secondary">Transaction failed. Operation changes rolled back. Transaction-level records and diagnostics describe the recorded execution.</p>}
      <details className="min-w-0 rounded-lg border border-split" open={showCalls} onToggle={event => setShowCalls(event.currentTarget.open)}>
        <summary className="cursor-pointer rounded-lg px-3 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">Recorded calls</summary>
        {showCalls && <div className="flex min-w-0 flex-col gap-3 border-t border-split p-3">
          {calls?.length ? <>
            <p className="text-xs text-secondary">{trace.data?.source === "orion" ? "Call order reported by Orion. Exact typed values require matched transaction metadata." : "Call order and typed values from transaction metadata."}</p>
            <Calls calls={calls} selected={selectedFrame?.path} href={path => href(`/transactions/${hash}`, { tab: "execution", frame: path })} />
            {selectedFrame
              ? <SelectedCall key={selectedFrame.path} frame={selectedFrame} />
              : <p className="text-xs text-secondary">{requestedFrame ? "The linked frame is unavailable in this trace." : "Select a call to inspect its arguments and return value."}</p>}
          </> : <p role="status" className="text-xs text-secondary">{trace.loading ? "Checking Orion for a call trace…" : "A matched call trace is unavailable for this transaction."}</p>}
        </div>}
      </details>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">Committed movement evidence</h3>
        {!successful ? <p className="text-xs text-secondary">The operations rolled back.</p>
          : <>
            {movements.length > 0 ? (
              <EvidenceList title="Transfers reported by the loaded operations" items={movements}>
                {move => <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                  <Address id={move.from} /><span className="text-secondary" aria-label="to">→</span><Address id={move.to} />
                  <code className="break-all">{move.amount} {move.asset}</code>
                  <Link href={`/operations/${move.operationId}`} prefetch={false} className="text-ios-blue underline">Operation</Link>
                </div>}
              </EvidenceList>
            ) : <p className="text-xs text-secondary">{completeOperations ? "The loaded operations reported no transfers." : "The available operations do not establish a transfer."}</p>}
            <a href="#balances" className="w-fit rounded-sm text-xs text-ios-blue underline focus-visible:ring-2 focus-visible:ring-ring">View transaction balance changes</a>
          </>}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">Authorization in the transaction envelope</h3>
        {authorization?.entries.length ? <>
          <p className="text-xs text-secondary">These entries describe the scope presented for authorization. The call trace shows observed execution.</p>
          <EvidenceList title="Authorization entries" items={authorization.entries}>
            {({ operation, entry }) => {
              const identity = authorizationIdentity(entry.credentials);
              return <div className="flex min-w-0 flex-col gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2 font-medium">
                  {operationLabel(operation, true)}
                  {identity ? <Address id={StellarAddress.fromScAddress(identity.address).toString()} /> : <span>Operation source account</span>}
                </div>
                {identity && <p className="text-xs text-secondary">Nonce <code>{identity.nonce.toString()}</code> · Expires at ledger <code>{identity.signatureExpirationLedger}</code></p>}
                <AuthorizationTree root={entry.rootInvocation} />
              </div>;
            }}
          </EvidenceList>
          {!authorization.complete && <p className="text-xs text-secondary">The envelope XDR retains the remaining authorization entries.</p>}
        </> : <p className="text-xs text-secondary">{authorization ? "The matching envelope contains no Soroban authorization entries." : "A matching transaction envelope is unavailable."}</p>}
      </div>
      {evidence ? <>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">Metadata return value</h3>
        {evidence.returnValue ? <Value value={evidence.returnValue} /> : <p className="text-secondary">Return value unavailable in this metadata.</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-medium">Transaction host measurements</h3>
        {evidence.measurements.length > 0 ? (
          <dl className="grid min-w-0 gap-2 rounded-lg border border-split p-3 sm:grid-cols-2 lg:grid-cols-4">
            {evidence.measurements.map(({ metric, label, value }) => <div className="min-w-0" key={metric}><dt className="text-xs text-secondary">{label}</dt><dd><code className="break-all">{value}</code></dd></div>)}
          </dl>
        ) : <p className="text-secondary">Transaction host measurements unavailable in this metadata.</p>}
      </div>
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
      </> : <p role="status" className="text-sm text-secondary">Execution metadata is unavailable for this transaction.</p>}
    </div>
  );
}
