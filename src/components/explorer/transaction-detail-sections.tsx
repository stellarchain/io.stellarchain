"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowSwap20Filled, Code20Filled, DocumentText20Filled, Signature20Filled } from "@fluentui/react-icons";
import { CircleAlert, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { reportsPartialArchiveCoverage } from "@/lib/archive-coverage";
import { decodeEnvelopeDetails } from "@/lib/envelope-details";
import { parseTransactionEffectPage, transactionEffectsPath, validateTransactionEffectContinuation } from "@/lib/effects";
import { parseTransactionToid } from "@/lib/operation-toid";
import { explainStellarResult } from "@/lib/stellar-result-explanations";
import { counted, isPoolShareAsset, shorten } from "@/lib/stellar-model";
import {
  formatTransactionFee,
  transactionEffectBalances,
  transactionResultOperationType,
  type transactionOperationRows,
  transactionXdrJson,
  type TransactionBalanceChange,
  type TransactionXdrPart,
} from "@/lib/transaction-detail-model";
import type { DetailTransaction } from "@/lib/transaction-detail-read";
import { transactionMovements, UNAVAILABLE_ASSET_IDENTITY, type EvidenceOperation, type TransactionOperationOutcome, type TransactionOutcome } from "@/lib/transaction-evidence";
import { transactionOperationType } from "@/lib/transaction-records";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/widgets/stellar/_parts";
import { RecordSheet } from "@/widgets/stellar/_records-parts";
import { Address } from "./address";
import { QueryError } from "./discovery-ui";
import { CopyButton } from "./entity-controls";
import { JsonCode, RawJson } from "./json-block";
import { Facts } from "./row-details";
import { OperationActivityRow } from "./operation-activity-row";
import { TransactionValue, type ValuationOperations } from "./transaction-value";

const LINK = "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export function TransactionHash({ value, label = "Copy transaction hash", link = false, full = false }: { value: string; label?: string; link?: boolean; /** Show every character, wrapping. */ full?: boolean }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      {link ? (
        <Link href={"/transactions/" + value} title={value} prefetch={false} className={cn("truncate font-mono", LINK)}>
          {shorten(value, 10)}
        </Link>
      ) : (
        <code className={full ? "break-all" : "truncate"} title={value}>
          {full ? value : shorten(value, 12)}
        </code>
      )}
      <CopyButton value={value} label={label} iconOnly />
    </span>
  );
}

/** An empty result said in one row: a sheet that holds nothing should not be the tallest thing on the page. */
function QuietEmpty({ title, description }: { title: string; description: string }) {
  return (
    <p className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 px-4 py-2.5 text-[0.8125rem]">
      <span className="font-medium text-heading">{title}</span>
      <span className="text-tertiary">{description}</span>
    </p>
  );
}

export function TransactionOperation({ op, index, now, result }: { op: EvidenceOperation; index?: number; now: number; result?: string }) {
  const reference = index ?? op.id;
  return (
    <OperationActivityRow op={op} now={now} index={index} result={result} showTransaction={false} showTime={false}>
      <Collapsible className="mt-3 min-w-0 border-t-[0.5px] border-split pt-2">
        <CollapsibleTrigger asChild>
          <Button variant="subtle-link" size="xs">
            Operation JSON
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="min-w-0 pt-2">
          <RawJson value={op} name={`Operation ${reference}`} label={`Copy operation ${reference} JSON`} />
        </CollapsibleContent>
      </Collapsible>
    </OperationActivityRow>
  );
}

type OperationRows = ReturnType<typeof transactionOperationRows>;

function FailedOperationReference({ operation, rows }: { operation: TransactionOperationOutcome; rows: OperationRows }) {
  const row = rows.find(({ position, result }) => position === operation.index && result === operation.code);
  const action = row?.op.type ?? transactionResultOperationType(operation.action);
  const label = `Operation ${operation.index}${action ? " · " + transactionOperationType(action).label : ""}`;
  return row ? <Link href={`/operations/${row.op.id}`} prefetch={false} className={cn("text-heading underline underline-offset-2", LINK)}>{label}</Link>
    : <span>{label}</span>;
}

export function TransactionFailure({ outcome, operationCount, rows }: { outcome: TransactionOutcome; operationCount: number; rows: OperationRows }) {
  const { failure } = outcome;
  const [primary, ...additional] = outcome.operations.length === operationCount ? failure?.operations ?? [] : [];
  const code = primary?.code ?? failure?.code;
  const reason = code ? explainStellarResult(code) ?? "Stellar recorded this failure code." :
    "The recorded result does not include a readable failure reason.";

  return (
    <Alert variant="destructive" role="region" aria-labelledby="transaction-failure-title" className="min-w-0">
      <CircleAlert aria-hidden="true" />
      <AlertTitle><h2 id="transaction-failure-title">Why it failed</h2></AlertTitle>
      <AlertDescription className="min-w-0 space-y-2 text-pretty">
        <p className="m-0 text-heading">{reason}{code === "txFailed" && " A specific operation result could not be verified."}</p>
        {code && (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-secondary">
            {primary && <FailedOperationReference operation={primary} rows={rows} />}
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <code className="min-w-0 wrap-anywhere rounded-sm bg-fill-tertiary px-1.5 py-0.5">{code}</code>
              <CopyButton value={code} label="Copy result code" subtle />
            </span>
          </div>
        )}
        {additional.length > 0 && (
          <details className="min-w-0 text-xs text-secondary">
            <summary className={cn("w-fit cursor-pointer py-1 font-medium text-heading", LINK)}>
              Additional failures ({additional.length})
            </summary>
            <ul className="space-y-2 border-t border-split pt-2">
              {additional.map(operation => {
                const explanation = explainStellarResult(operation.code);
                return (
                  <li key={operation.index} className="space-y-0.5">
                    <FailedOperationReference operation={operation} rows={rows} />
                    <code className="ml-2 wrap-anywhere">{operation.code}</code>
                    {explanation && <div>{explanation}</div>}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </AlertDescription>
    </Alert>
  );
}

function AssetName({ asset }: { asset: string }) {
  if (asset === UNAVAILABLE_ASSET_IDENTITY) return <span className="text-tertiary">{asset}</span>;
  const pool = isPoolShareAsset(asset),
    native = asset === "native" || asset === "XLM";
  return (
    <Link href={pool ? "/liquidity-pools/" + asset.slice(5) : "/assets/" + encodeURIComponent(native ? "XLM" : asset)} title={asset} prefetch={false} className={cn("text-secondary hover:text-heading", LINK)}>
      {pool ? "Pool shares · " + shorten(asset.slice(5), 4) : native ? "XLM" : asset.split(":")[0]}
    </Link>
  );
}

/**
 * The transaction's net balance changes, from execution metadata or, when the
 * metadata does not cover every operation, from its effects. The board's
 * widget and the sheet below it read the same state.
 */
export function useTransactionBalances({ tx, operations, loadingOperations, metaBalances, effectsAvailable }: { tx: DetailTransaction; operations: EvidenceOperation[]; loadingOperations: boolean; metaBalances: TransactionBalanceChange[] | null; effectsAvailable: boolean }) {
  const [raw, setRaw] = useState(false);
  const needsEffects = tx.successful && metaBalances === null;
  // Legacy parents need admitted operation IDs. Modern IDs prove lineage
  // without making their effects wait for the operation request.
  const needsOperationWitness = parseTransactionToid(tx.paging_token) === null;
  const operationWitnesses = needsOperationWitness ? operations : undefined;
  const ready = !needsOperationWitness || !loadingOperations;
  const path = effectsAvailable && ready && (raw || needsEffects) ? transactionEffectsPath(tx.hash) : null;
  const readEffects = useCallback((requestPath: string, fresh = false) =>
    cachedRead(requestPath, fresh, value => parseTransactionEffectPage(value, tx, operationWitnesses)), [tx, operationWitnesses]);
  const effects = useInfiniteExplorerRead(path, { read: readEffects, validateNext: validateTransactionEffectContinuation });
  const rows = effects.data?._embedded.records;
  const unverified = effects.data?.unverifiedMembership || effects.continuationPages?.some(page => page.unverifiedMembership);
  const incomplete = !!unverified || effects.hasMore || reportsPartialArchiveCoverage(effects.data?.coverage)
    || effects.continuationPages?.some(page => reportsPartialArchiveCoverage(page.coverage)) === true;
  const balances = useMemo(() => tx.successful ? metaBalances ?? transactionEffectBalances(rows ?? [], !!rows && !incomplete) : [], [tx.successful, metaBalances, rows, incomplete]);
  const moves = useMemo(() => transactionMovements(tx, operations), [tx, operations]);
  return { raw, setRaw, needsEffects, effects, rows, incomplete, unverified, loadingEffects: effects.loading || !ready, balances, moves, fromMetadata: metaBalances !== null };
}

export function TransactionBalances({ tx, state, index }: { tx: DetailTransaction; state: ReturnType<typeof useTransactionBalances>; index?: number }) {
  const { raw, setRaw, needsEffects, effects, rows, incomplete, unverified, loadingEffects, balances, moves, fromMetadata } = state;
  return (
    <RecordSheet
      id="balances"
      index={index}
      icon={<ArrowSwap20Filled />}
      tint="var(--ios-green)"
      title="Balance changes"
      subtitle={!tx.successful ? "Nothing committed" : balances?.length ? (fromMetadata ? "Account and trustline changes from transaction metadata · fees shown above" : "Net changes from all returned balance effects · fees shown above") : "Net change per account and asset"}
      extra={
        <Button size="xs" variant="subtle-link" aria-expanded={raw} onClick={() => setRaw(!raw)}>
          {raw ? "Hide effects" : "Raw effects"}
        </Button>
      }
      flush
    >
      {!tx.successful ? (
        <QuietEmpty title="No balance changes committed" description="The operations did not commit. The transaction fee still applies." />
      ) : balances?.length ? (
        <ul className="min-w-0">
          {balances.map((row) => {
            const out = row.delta.startsWith("-");
            return (
              <li key={row.account + row.asset} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t-[0.5px] border-split px-4 py-2 text-[0.8125rem] first:border-t-0">
                <Address id={row.account} />
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cn("inline-flex min-h-6 max-w-full items-center rounded-full px-2.5 font-mono text-xs font-medium break-all tabular-nums", out ? "bg-fill-tertiary text-heading" : "bg-ios-green/15 text-ios-green-deep")}>
                    {out ? "" : "+"}
                    {row.delta}
                  </span>
                  <AssetName asset={row.asset} />
                </span>
              </li>
            );
          })}
        </ul>
      ) : balances ? (
        <QuietEmpty title="No balance changes returned" description="No account or trustline balance changes were recorded." />
      ) : loadingEffects ? (
        <div className="p-4">
          <Skeleton role="status" aria-label="Loading balance effects" className="h-24 w-full" />
        </div>
      ) : (
        <div className="p-4">
          <Alert>
            <Info />
            <AlertTitle>{incomplete ? "Balance changes incomplete" : "Balance changes unavailable"}</AlertTitle>
            <AlertDescription>{effects.hasMore ? "Load the remaining effects to calculate complete balance changes." : unverified ? "Some returned effects could not be tied to this transaction." : incomplete ? "Orion reports incomplete effect history for this transaction." : "Balance changes are unavailable from the returned metadata and effects."}</AlertDescription>
          </Alert>
        </div>
      )}
      {moves.length > 0 && (
        <div className="flex min-w-0 flex-col gap-2 border-t-[0.5px] border-split p-4">
          <h3 className="text-[0.6875rem] font-medium tracking-wide text-tertiary uppercase">Reported transfers</h3>
          {moves.map((move, i) => (
            <div key={i} className="flex min-w-0 flex-wrap items-center gap-2 text-[0.8125rem]">
              <Address id={move.from} />
              <span className="text-tertiary" aria-label="to">
                →
              </span>
              <Address id={move.to} />
              <span className="font-mono text-heading">{move.amount}</span>
              <AssetName asset={move.asset} />
              {move.sendAmount && (
                <span className="text-xs text-tertiary">
                  via {move.sendAmount} {move.sendAsset?.split(":")[0]}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {(needsEffects || raw) && (effects.error || effects.hasMore) && (
        <div className="flex flex-col gap-2 border-t-[0.5px] border-split p-4">
          <QueryError error={effects.error} retry={effects.retry} rateLimited={effects.rateLimited} />
          {effects.hasMore && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-xs text-tertiary">{counted(rows?.length ?? 0, "effect")} loaded. More effects are available.</p>
              <QueryError error={effects.loadError} retry={() => void effects.loadMore()} rateLimited={effects.loadRateLimited} />
              {(!effects.loadError || effects.loadRateLimited) && (
                <Button size="sm" variant="outline" disabled={effects.loadingMore} onClick={() => void effects.loadMore()}>
                  {effects.loadingMore ? "Loading effects…" : "Load remaining effects"}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {raw && (
        <div className="min-w-0 border-t-[0.5px] border-split p-4">{rows ? <RawJson value={rows} name="Returned effects" label="Copy returned effects JSON" /> : !effects.error && <Skeleton role="status" aria-label="Loading effects" className="h-24 w-full" />}</div>
      )}
    </RecordSheet>
  );
}

export function Fee({ value, valuation }: {
  value?: string | null;
  valuation?: { transaction: DetailTransaction; operations: ValuationOperations };
}) {
  const formatted = formatTransactionFee(value);
  if (formatted === null) return <span className="text-tertiary">Unavailable</span>;
  const label = (
    <span className="whitespace-nowrap">
      <span className="font-mono tabular-nums">{formatted}</span> XLM
    </span>
  );
  return valuation ? (
    <TransactionValue
      transaction={valuation.transaction}
      operations={valuation.operations}
      createdAt={valuation.transaction.created_at}
      fee={formatted.replaceAll(",", "")}
    >
      {label}
    </TransactionValue>
  ) : label;
}

const xdrFields = { envelope: "envelope_xdr", result: "result_xdr", meta: "result_meta_xdr", fee: "fee_meta_xdr" } as const;

export function TransactionXdr({ tx, index }: { tx: DetailTransaction; index?: number }) {
  const [part, setPart] = useState<TransactionXdrPart>("envelope"),
    [mode, setMode] = useState("raw");
  const value = tx[xdrFields[part]],
    decoded = useMemo(() => (mode === "decoded" ? transactionXdrJson(part, value) : null), [mode, part, value]);
  const tabs = (Object.keys(xdrFields) as TransactionXdrPart[]).filter((key) => key !== "fee" || tx.fee_meta_xdr).map((key) => ({ value: key, label: key === "fee" ? "Fee meta" : key[0].toUpperCase() + key.slice(1) }));
  const name = part === "fee" ? "Fee metadata" : part[0].toUpperCase() + part.slice(1);
  return (
    <Tabs value={part} onValueChange={(next) => setPart(next as TransactionXdrPart)} className="min-w-0 gap-0">
      <RecordSheet
        id="technical"
        index={index}
        icon={<Code20Filled />}
        tint="var(--ios-teal)"
        title="Transaction XDR"
        subtitle={`${name} · ${mode === "raw" ? "base64" : "decoded JSON"}`}
        extra={
          <ToggleGroup type="single" size="sm" variant="outline" value={mode} onValueChange={(next) => next && setMode(next)} aria-label="XDR format" className="shrink-0">
            <ToggleGroupItem value="raw">Raw</ToggleGroupItem>
            <ToggleGroupItem value="decoded">Decoded</ToggleGroupItem>
          </ToggleGroup>
        }
        flush
      >
        <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-1.5">
          <div className="min-w-0 flex-1 overflow-x-auto">
            <TabsList variant="line" aria-label="Transaction data">
              {tabs.map((tab) => (
                <TabsTrigger key={tab.value} value={tab.value}>
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {(mode === "raw" ? value : decoded) && <CopyButton value={mode === "raw" ? value : decoded!} label={mode === "raw" ? `Copy ${part} XDR` : `Copy decoded ${part} JSON`} iconOnly />}
        </div>
        <TabsContent value={part} className="min-w-0 border-t-[0.5px] border-split bg-fill-quaternary">
          {value ? (
            mode === "raw" ? (
              <pre tabIndex={0} aria-label={`${part} raw XDR`} className="max-h-64 overflow-auto p-4 text-xs leading-5 break-all whitespace-pre-wrap">
                {value}
              </pre>
            ) : decoded ? (
              <JsonCode text={decoded} label={`${part} decoded XDR`} className="max-h-[32rem] p-4" />
            ) : (
              <p className="p-4 text-[0.8125rem] text-secondary">This XDR could not be decoded. Switch to Raw to inspect the original value.</p>
            )
          ) : (
            <p className="p-4 text-[0.8125rem] text-secondary">This XDR was not returned by the source.</p>
          )}
        </TabsContent>
      </RecordSheet>
    </Tabs>
  );
}

export function TransactionSignatures({ envelope, index }: { envelope: ReturnType<typeof decodeEnvelopeDetails>; index?: number }) {
  const signatures = envelope?.signatures ?? [];
  return (
    <RecordSheet
      id="signatures"
      index={index}
      icon={<Signature20Filled />}
      tint="var(--ios-indigo)"
      title="Signatures"
      subtitle={envelope ? "Decoded from the transaction envelope" : "The envelope could not be decoded"}
      extra={envelope ? <StatusPill tone="neutral">{signatures.length}</StatusPill> : undefined}
      flush
    >
      {signatures.length ? (
        <div className="min-w-0 overflow-hidden">
        <ol className="-mt-px grid min-w-0 xl:grid-cols-2">
          {signatures.map((signature, i) => (
            <li key={i} className="flex min-w-0 flex-col gap-1 border-t border-split/60 px-4 py-2.5 text-[0.8125rem] xl:odd:border-r">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-fill-tertiary text-[10px] font-semibold text-secondary tabular-nums">{i + 1}</span>
                  <span className="font-medium text-heading">{signature.scope}</span>
                  <span className="rounded-full bg-fill-tertiary px-2 py-0.5 font-mono text-[11px] text-secondary">hint {signature.hint}</span>
                </span>
                <CopyButton value={signature.signature} label={`Copy signature ${i + 1}`} iconOnly />
              </div>
              <code className="text-xs leading-5 break-all text-tertiary">{signature.signature}</code>
            </li>
          ))}
        </ol>
        </div>
      ) : (
        <QuietEmpty title={envelope ? "No signatures returned" : "Signatures unavailable"} description={envelope ? "No signatures in the envelope." : "The transaction envelope could not be decoded."} />
      )}
    </RecordSheet>
  );
}

/** The sheet that opens the envelope's remaining facts: exact hash, payers, limits and preconditions. */
export function TransactionEnvelope({ rows, index }: { rows: { label: ReactNode; value: ReactNode }[]; index?: number }) {
  return (
    <RecordSheet id="details" index={index} icon={<DocumentText20Filled />} tint="var(--ios-blue)" title="Envelope" subtitle="Exact identifiers, limits and preconditions as signed">
      <Facts label="Transaction details" rows={rows} columns />
    </RecordSheet>
  );
}
