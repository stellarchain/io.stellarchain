"use client";

import {
  ArrowClockwise16Regular,
  ArrowSwap20Filled,
  Braces16Regular,
  CheckmarkCircle20Filled,
  Flowchart20Filled,
  Info16Regular,
} from "@fluentui/react-icons";
import { KindTile } from "./entity-name";
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Stack20Filled } from "@fluentui/react-icons";
import { Accordion } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { EvidenceDownload } from "@/components/explorer/evidence-download";
import { cachedRead, seededRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useTransactionOperations } from "@/hooks/use-transaction-operations";
import { useTransactionRisk } from "@/hooks/use-risk-signals";
import { decodeEnvelopeDetails } from "@/lib/envelope-details";
import type { EvidenceSection } from "@/lib/evidence-bundle.mjs";
import { decodeTransactionMetaDetails, formatTransactionFee, transactionOperationRows, transactionResourceFees } from "@/lib/transaction-detail-model";
import { parseTransactionDetail, type DetailTransaction } from "@/lib/transaction-detail-read";
import { decodeInvocation } from "@/lib/transaction-evidence";
import { memoReading } from "@/lib/transaction-memo";
import { decodeTransactionOutcome } from "@/lib/transaction-xdr";
import { diagnoseFailure } from "@/lib/transaction-failure";
import { sorobanFailure } from "@/lib/soroban-execution";
import { isTransactionHash } from "@/lib/transaction-identity";
import { transactionOperationsPath } from "@/lib/transaction-operation-read";
import { ACTION_UNKNOWN, transactionAction } from "@/lib/transaction-action";
import { transactionReceiptSections } from "@/lib/transaction-receipt";
import { number, shorten, utcDateTime } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { Placeholder, StatusPill } from "@/widgets/stellar/_parts";
import { RecordSheet } from "@/widgets/stellar/_records-parts";
import { TxActionWidget } from "@/widgets/stellar/tx-action";
import { TxBalancesWidget } from "@/widgets/stellar/tx-balances";
import { TxFailureWidget } from "@/widgets/stellar/tx-failure";
import { TxFeeWidget } from "@/widgets/stellar/tx-fee";
import { TxLifecycleWidget } from "@/widgets/stellar/tx-lifecycle";
import { TxOperationsWidget } from "@/widgets/stellar/tx-operations";
import { TxResourcesWidget } from "@/widgets/stellar/tx-resources";
import { TxSorobanFeeWidget } from "@/widgets/stellar/tx-soroban-fee";
import { TxSourceWidget } from "@/widgets/stellar/tx-source";
import { TxTimeWidget } from "@/widgets/stellar/tx-time";
import { ActionSentence } from "./action-sentence";
import { Address } from "./address";
import { QueryError } from "./discovery-ui";
import { CopyButton, EntityWatchButton } from "./entity-controls";
import { EntityHero, HeroIdentifier } from "./page-header";
import { Fee, TransactionBalances, TransactionEnvelope, TransactionHash, TransactionOperation, TransactionSignatures, TransactionXdr, useTransactionBalances } from "./transaction-detail-sections";
import { RawJson } from "./json-block";
import { RiskWarning } from "./risk-warning";

const nonzero = (value: unknown): boolean => value !== null && value !== undefined && value !== "" && value !== "0" && value !== 0 && (typeof value !== "object" || Object.values(value).some(nonzero));

const LINK = "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
const sorobanOperations = new Set(["invoke_host_function", "extend_footprint_ttl", "bump_footprint_expiration", "restore_footprint"]);
const SorobanExecutionEvidence = dynamic(() => import("./soroban-execution-evidence").then(module => module.SorobanExecutionEvidence), {
  loading: () => <p role="status" className="text-sm text-secondary">Loading execution inspector…</p>,
});

// The board leads with the action, then three facts. These spans keep it gapless as
// declared, before the shell's fill runs: the action takes three cells wherever there
// are four or more, and the operations a second where there are two. A Soroban board
// carries one more large cell, placed before the balances: the fee split pairs with
// it, and without one the lifecycle spans the row. A failure's diagnosis takes a
// third cell at four columns; at six, the fill completes a failed board.
const ACTION_SPAN = "@min-[832px]:col-span-3";
const OPERATIONS_SPAN = "@max-[832px]:col-span-2";
const FAILURE_SPAN = "@min-[832px]:@max-[1256px]:col-span-3";
const WIDE_ON_FOUR = "@min-[832px]:col-span-4 @min-[1256px]:col-span-2";
const WIDE_ON_SIX = "@min-[1256px]:col-span-4";

/**
 * The header's hash. On a header narrower than 480px it shares the line with the kind, so it is
 * cut to 4…4 there and the line still fits at 320px; the title and the copy control hold it whole.
 */
function HeroHash({ hash }: { hash: string }) {
  return (
    <code title={hash}>
      <span className="@max-[480px]/hero:hidden">
        <HeroIdentifier value={hash} chars={8} />
      </span>
      <span className="@min-[480px]/hero:hidden">{shorten(hash, 4)}</span>
    </code>
  );
}

/** A headline that is still being read: its room on the line, and in words what is awaited. */
function PendingTitle({ children }: { children: string }) {
  return (
    <>
      <Placeholder className="h-6 w-56 max-w-full" />
      <span className="sr-only">{children}</span>
    </>
  );
}

/**
 * Whether the transaction took effect, read after what it did. Success is spelled out where the
 * header has room and is a tick where it has not; a failure is always spelled out. The result
 * code reads on hover.
 */
function Outcome({ successful, code }: { successful: boolean; code?: string | null }) {
  return (
    <span data-slot="transaction-outcome" title={code ?? undefined} className="flex shrink-0 items-center">
      {/* The icon sets its own display, so the tick is hidden by its wrapper. */}
      {successful && (
        <span aria-hidden className="flex text-ios-green @min-[520px]/hero:hidden">
          <CheckmarkCircle20Filled />
        </span>
      )}
      <StatusPill tone={successful ? "green" : "red"} className={successful ? "@max-[520px]/hero:sr-only" : undefined}>
        {successful ? "Successful" : "Failed"}
      </StatusPill>
    </span>
  );
}

export function TransactionDetailPage({ id, initial }: { id: string; initial?: unknown }) {
  const valid = isTransactionHash(id);
  const path = valid ? `/transactions/${id}` : null;
  const decode = useCallback((value: unknown) => parseTransactionDetail(value, id), [id]);
  const loader = useCallback((fresh: boolean) => cachedRead(path!, fresh, decode), [path, decode]);
  // A closed transaction can arrive with the page: it is shown at once, and read only if that fails.
  const [seeded] = useState(() => seededRead(path, initial, decode));
  const read = useExplorerQuery(path, loader, { refreshInterval: 0, initial: seeded }),
    tx = read.data;
  if (tx) return <TransactionRecord key={tx.hash} tx={tx} error={read.error} retry={read.retry} stale={read.stale} />;
  const pending = valid && !read.error;
  return (
    <div className={cn("explorer-page", pending && "min-h-svh")}>
      <EntityHero
        kind={pending ? "Transaction" : undefined}
        media={<KindTile tint="var(--ios-blue)"><ArrowSwap20Filled /></KindTile>}
        title={pending ? <PendingTitle>Loading transaction…</PendingTitle> : "Transaction"}
        badges={pending ? <Skeleton className="h-5 w-20 rounded-full" aria-hidden="true" /> : undefined}
        identifier={valid ? <HeroHash hash={id.toLowerCase()} /> : undefined}
        actions={
          pending ? (
            <div className="flex gap-1.5" aria-hidden="true">
              <Skeleton className="size-7" />
              <Skeleton className="size-7" />
              <Skeleton className="size-7" />
            </div>
          ) : undefined
        }
      />
      {!valid ? (
        <Alert variant="destructive">
          <Info16Regular />
          <AlertTitle>Invalid transaction hash</AlertTitle>
          <AlertDescription>A transaction hash contains 64 hexadecimal characters.</AlertDescription>
        </Alert>
      ) : read.error ? (
        <QueryError error={read.error} retry={read.retry} />
      ) : (
        <div role="status" aria-label="Loading transaction" className="shelf-grid">
          {/* The board's own shape: the action, three facts, then three wider cells. */}
          <div className="bento">
            {["col-span-2 " + ACTION_SPAN, "", "", OPERATIONS_SPAN, "col-span-2", "col-span-2", "col-span-2"].map((span, index) => (
              <Skeleton key={index} className={cn("rounded-widget", span)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TransactionRecord({ tx, error, retry, stale }: { tx: DetailTransaction; error?: string; retry: () => void; stale?: boolean }) {
  const params = useSearchParams();
  const tab = params.get("tab");
  const [inspectExecution, setInspectExecution] = useState(tab === "execution");
  const operations = useTransactionOperations(tx);
  const ops = useMemo(() => operations.data?.records ?? [], [operations.data]);
  const envelope = useMemo(() => decodeEnvelopeDetails(tx.envelope_xdr), [tx.envelope_xdr]);
  const meta = useMemo(() => decodeTransactionMetaDetails(tx.result_meta_xdr), [tx.result_meta_xdr]);
  const outcome = useMemo(
    () => decodeTransactionOutcome(tx.result_xdr),
    [tx.result_xdr],
  );
  const { code: result, operations: results } = outcome;
  const operationRows = useMemo(
    () => transactionOperationRows(operations.data, tx, results),
    [operations.data, tx, results],
  );
  const diagnosis = useMemo(
    () => (tx.successful ? null : diagnoseFailure(outcome, tx.operation_count, sorobanFailure(meta?.executionMeta ?? null))),
    [tx.successful, tx.operation_count, outcome, meta],
  );
  const risk = useTransactionRisk(tx, ops);
  const balanceState = useTransactionBalances({ tx, operations: ops, loadingOperations: operations.loading, metaBalances: meta?.operationCount === tx.operation_count ? meta.balances : null, effectsAvailable: true });
  const operationPath = transactionOperationsPath(tx.hash);
  const receiptSections: EvidenceSection[] = [
    ...transactionReceiptSections(tx),
    {
      name: "Admitted operations", path: operationPath,
      ...(operations.data ? {
        state: operations.data.complete ? "recorded" : "partial", representation: "json",
        data: operationRows.map(({ op, position, result }) => ({ id: op.id, type: op.type, position, result })),
      } : { state: "unavailable", detail: "The operation page has not supplied verified membership." }),
    },
    tx.successful && operations.data ? {
      name: "Reported operation movements", path: operationPath,
      state: operations.data.complete ? "recorded" : "partial", representation: "json", data: balanceState.moves,
    } : {
      name: "Reported operation movements", path: operationPath, state: "unavailable",
      detail: tx.successful ? "Matching loaded operations are unavailable." : "The transaction's operations did not commit.",
    },
  ];
  const [now, setNow] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNow(Date.now()));
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (operations.loading || !tab) return;
    const target = tab === "movements" ? "balances" : tab;
    if (["operations", "execution", "balances", "resources", "technical"].includes(target)) {
      const frame = requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: "start" }));
      return () => cancelAnimationFrame(frame);
    }
  }, [tab, operations.loading]);

  // What the transaction did. The header states all of it; the Action cell shows its first operation.
  const action = useMemo(() => transactionAction(tx, operations.data, operations.loading), [tx, operations.data, operations.loading]);
  const known = action.state === "known";
  // Operations that cannot all be read leave nothing to state: the header names the record, as it did
  // before, and the Action cell says why. A status is not the page's name.
  const unread = action.state === "unavailable" || action.state === "incomplete";
  const unstated = known ? null : <span className="font-medium text-secondary">{ACTION_UNKNOWN[action.state]}</span>;
  const first = ops[0],
    call = first ? decodeInvocation(first) : null;
  // The transfer the first operation reported, when it reported one.
  const move = first ? balanceState.moves.find((item) => item.operationId === first.id) : undefined;
  const target = !known || !first ? null : call ? call.contract : [move?.to, first.to, first.account, first.into].find((value): value is string => typeof value === "string" && /^[GC][A-Z2-7]{55}$/.test(value) && value !== first.source_account);
  const preconditions = nonzero(tx.preconditions) ? tx.preconditions : null;
  const feeBump = envelope?.feeBump || !!tx.inner_transaction;
  const innerHash = envelope?.innerHash ?? tx.inner_transaction?.hash;
  const memo = memoReading(tx.memo_type, tx.memo);
  const feeSource = envelope?.feeSource ?? tx.fee_account ?? tx.source_account;
  const maxFee = envelope?.maxFee ?? tx.max_fee;
  const resources = envelope?.resources;
  const isSoroban = !!resources || !!meta?.soroban || ops.some(op => sorobanOperations.has(op.type));
  const sorobanFees = resources ? transactionResourceFees(meta?.fees ?? null, resources.resourceFee, tx.fee_charged) : null;
  const feeUsed = sorobanFees && Number(resources!.resourceFee) > 0 ? Number(sorobanFees.resourceCharged) / Number(resources!.resourceFee) : null;
  const balances = balanceState.balances;
  return (
    <div className="explorer-page" data-slot="transaction-detail">
      <EntityHero
        kind={unread ? undefined : "Transaction"}
        media={<KindTile tint="var(--ios-blue)"><ArrowSwap20Filled /></KindTile>}
        title={action.state === "known" ? <ActionSentence parts={action.parts} /> : action.state === "loading" ? <PendingTitle>{ACTION_UNKNOWN.loading}</PendingTitle> : "Transaction"}
        nameProps={action.state === "known" ? { title: action.description } : undefined}
        mark={<Outcome successful={tx.successful} code={result} />}
        badges={
          (feeBump || isSoroban) && (
            <>
              {feeBump && <StatusPill tone="blue">Fee bump</StatusPill>}
              {isSoroban && <StatusPill tone="neutral">Soroban</StatusPill>}
            </>
          )
        }
        identifier={
          <>
            <HeroHash hash={tx.hash} />
            <CopyButton value={tx.hash} label="Copy transaction hash" subtle iconOnly />
          </>
        }
        facts={[
          <span key="ledger">{`Ledger ${number(tx.ledger)}`}</span>,
          <time key="at" dateTime={tx.created_at} className="tabular-nums">
            {utcDateTime(tx.created_at)}
          </time>,
        ]}
        actions={
          <>
            <EntityWatchButton reference={{ kind: "transaction", id: tx.hash }} compact />
            <CopyButton label="Copy page link" iconOnly />
            <EvidenceDownload kind="transaction" subject={tx.hash.toLowerCase()} sections={receiptSections} />
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label="View JSON">
                  <Braces16Regular />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90svh] min-w-0 overflow-y-auto sm:max-w-3xl">
                <DialogHeader>
                  <DialogTitle>Transaction JSON</DialogTitle>
                  <DialogDescription>Original transaction record, with exact identifiers and amounts.</DialogDescription>
                </DialogHeader>
                <RawJson value={tx} name="Transaction" label="Copy transaction JSON" />
              </DialogContent>
            </Dialog>
          </>
        }
      />
      <RiskWarning signals={risk.signals} scope="transaction" snapshot={risk.snapshot} />
      <QueryError error={error} retry={retry} />
      {stale && (
        <p role="status" className="text-xs text-tertiary">
          Showing the last transaction loaded. Refresh failed.
        </p>
      )}

      <div className="shelf-grid">
        <div className="bento">
          {/* A failure leads with its diagnosis; what was attempted and the facts sit beside it on a wide board. */}
          {diagnosis && <TxFailureWidget index={0} diagnosis={diagnosis} operationCount={tx.operation_count} rows={operationRows} className={FAILURE_SPAN} />}
          <TxActionWidget index={0} loading={action.state === "loading"} successful={tx.successful} sentence={action.state === "known" ? <ActionSentence parts={action.first.parts} /> : unstated} from={tx.source_account} to={target} toRole={call ? "Contract" : "Destination"} more={known ? tx.operation_count - 1 : 0} subtitle={unread ? "Not decoded" : undefined} className={ACTION_SPAN} />
          <TxFeeWidget index={1} charged={tx.fee_charged} max={maxFee}>
            <Fee value={tx.fee_charged} valuation={{ transaction: tx, operations }} />
          </TxFeeWidget>
          <TxTimeWidget index={2} at={tx.created_at} now={now} />
          <TxOperationsWidget index={3} count={tx.operation_count} types={ops.map((op) => op.type)} loading={operations.loading} className={OPERATIONS_SPAN} />
          <TxLifecycleWidget index={4} successful={tx.successful} ledger={tx.ledger} signatures={envelope ? envelope.signatures.length : null} operations={tx.operation_count} feeBump={feeBump} className={resources && !sorobanFees ? WIDE_ON_SIX : undefined} />
          {resources && <TxResourcesWidget index={5} budget={resources} bid={formatTransactionFee(resources.resourceFee)} feeUsed={feeUsed} />}
          {tx.successful && <TxBalancesWidget
            index={6}
            state={balances ? "ready" : balanceState.effects.loading ? "loading" : "unavailable"}
            balances={balances ?? []}
            loaded={balanceState.effects.hasMore ? (balanceState.rows?.length ?? 0) : null}
          />}
          <TxSourceWidget
            index={7}
            source={tx.source_account}
            sequence={envelope?.sequence ?? tx.source_account_sequence ?? null}
            memo={tx.memo}
            memoType={tx.memo_type}
            feePayer={feeSource !== tx.source_account ? feeSource : null}
            feeBump={feeBump}
          />
          {resources && sorobanFees && <TxSorobanFeeWidget index={8} bid={resources.resourceFee} fees={sorobanFees} className={WIDE_ON_FOUR} />}
        </div>
      </div>

      <RecordSheet
        id="operations"
        index={2}
        icon={<Stack20Filled />}
        tint="var(--ios-teal)"
        title={`Operations (${number(tx.operation_count)})`}
        subtitle="In transaction order"
        flush
      >
        {operations.error && (
          <div className="p-4">
            <QueryError error={operations.error} retry={operations.retry} />
          </div>
        )}
        {operations.loading ? (
          <div role="status" aria-label="Loading operations" className="p-4">
            <Skeleton className="h-12 w-full" />
          </div>
        ) : (
          <Accordion type="multiple" aria-label="Transaction operations">
            {operationRows.map(({ op, position, result }) => (
              <TransactionOperation key={op.id} op={op} index={position} now={now} result={result} />
            ))}
          </Accordion>
        )}
        {operations.data && !operations.data.complete && (
          <div className="border-t-[0.5px] border-split p-4">
            <Alert>
              <Info16Regular />
              <AlertTitle>Operation details are incomplete</AlertTitle>
              <AlertDescription>
                {ops.length} of {tx.operation_count} operations returned.
                <Button size="sm" variant="outline" onClick={operations.retry}>
                  <ArrowClockwise16Regular data-icon="inline-start" />
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        )}
      </RecordSheet>

      {isSoroban && (
        <RecordSheet id="execution" icon={<Flowchart20Filled />} tint="var(--ios-purple)" title="Soroban execution" subtitle="Return value, events, recorded calls, and storage history from the transaction metadata">
          <Collapsible open={inspectExecution} onOpenChange={setInspectExecution} className="min-w-0">
            <CollapsibleTrigger asChild><Button size="sm" variant="outline">{inspectExecution ? "Hide execution" : "Inspect execution"}</Button></CollapsibleTrigger>
            <CollapsibleContent className="min-w-0 pt-3">
              {inspectExecution && <SorobanExecutionEvidence transaction={tx} meta={meta?.executionMeta ?? null} operationRows={operationRows} movements={balanceState.moves} completeOperations={operations.data?.complete === true} />}
            </CollapsibleContent>
          </Collapsible>
        </RecordSheet>
      )}

      <TransactionBalances tx={tx} state={balanceState} index={3} />

      <div className="flex min-w-0 flex-col gap-(--explorer-page-gap)">
        <TransactionEnvelope
          index={4}
          rows={[
            { label: "Hash", value: <TransactionHash value={tx.hash} full label="Copy hash" /> },
            {
              label: "Ledger",
              value: (
                <Link href={`/ledgers/${tx.ledger}`} prefetch={false} className={cn("font-mono tabular-nums", LINK)}>
                  {number(tx.ledger)}
                </Link>
              ),
            },
            {
              label: "Time",
              value: (
                <time dateTime={tx.created_at} className="tabular-nums">
                  {new Date(tx.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })} <span className="text-tertiary">UTC</span>
                </time>
              ),
            },
            { label: "Source", value: <Address id={tx.source_account} copy /> },
            ...(tx.source_account_muxed ? [{ label: "Muxed source", value: <Address id={tx.source_account_muxed} copy /> }] : []),
            ...(feeBump || feeSource !== tx.source_account ? [{ label: feeBump ? "Fee paid by" : "Fee payer", value: <Address id={feeSource} copy /> }] : []),
            {
              label: "Fee",
              value: (
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span>
                    <Fee value={tx.fee_charged} /> charged
                  </span>
                  {maxFee && (
                    <span className="text-xs text-tertiary">
                      · {feeBump ? "outer max" : "max"} <Fee value={maxFee} />
                    </span>
                  )}
                  {feeBump && envelope?.innerMaxFee && (
                    <span className="text-xs text-tertiary">
                      · inner max <Fee value={envelope.innerMaxFee} />
                    </span>
                  )}
                </span>
              ),
            },
            ...(innerHash ? [{ label: "Inner hash", value: <TransactionHash value={innerHash} label="Copy inner transaction hash" link /> }] : []),
            { label: "Sequence", value: <code className="break-all">{envelope?.sequence ?? tx.source_account_sequence ?? "Unavailable"}</code> },
            {
              label: "Memo",
              value:
                memo.state === "present" ? (
                  <span>
                    <code className="break-all">{memo.value ?? "Unavailable"}</code> <span className="text-xs text-tertiary">({memo.type ?? "type unavailable"})</span>
                  </span>
                ) : (
                  // Only a record that says `none` has no memo; a missing field is unknown.
                  <span className="text-tertiary">{memo.state === "none" ? "none" : "Unavailable"}</span>
                ),
            },
            ...(preconditions
              ? [
                  {
                    label: "Preconditions",
                    value: (
                      <details className="min-w-0">
                        <summary className="w-fit cursor-pointer text-secondary">View preconditions</summary>
                        <RawJson value={preconditions} name="Preconditions" label="Copy preconditions JSON" className="mt-2" codeClassName="max-h-48" />
                      </details>
                    ),
                  },
                ]
              : []),
          ]}
        />
        <TransactionSignatures envelope={envelope} index={5} />
      </div>
      <TransactionXdr key={tx.hash + ":xdr"} tx={tx} index={6} />
    </div>
  );
}
