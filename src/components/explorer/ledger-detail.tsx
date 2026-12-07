"use client";
import { ArrowLeft16Regular, ArrowRight16Regular, Cube20Filled } from "@fluentui/react-icons";
import { KindTile } from "./entity-name";
import { SectionTabs } from "./section-tabs";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { cachedRead, seededRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useDirectory } from "@/hooks/use-directory";
import { useHistoryLoader } from "@/hooks/use-history-scope";
import { readTransactionCollection } from "@/hooks/transaction-collection-query";
import { controlledHistoryRead, type HistoryReadControl } from "@/lib/history-control";
import { nextRecordPath } from "@/lib/infinite-records";
import { ledgerCapacity, ledgerCloseInterval } from "@/lib/ledger-capacity";
import { isLedgerCloseRecord, isLedgerDetailRecord } from "@/lib/ledger-detail-read";
import { parseLedgerSequence } from "@/lib/ledger-sequence";
import { ledgerTransactionCollectionPath, validateTransactionCollectionContinuation } from "@/lib/transaction-collection-read";
import { ACTIVE_QUORUM_REGISTRY } from "@/lib/quorum-registry";
import { describeValidator, toLedRecord } from "@/lib/validators";
import { type Ledger, type Transaction, number, relativeTime, utcDateTime } from "@/lib/stellar-model";
import { StatusPill } from "@/widgets/stellar/_parts";
import { LedgerAppliedWidget } from "@/widgets/stellar/ledger-applied";
import { LedgerChainWidget } from "@/widgets/stellar/ledger-chain";
import { LedgerCloseWidget } from "@/widgets/stellar/ledger-close";
import { LedgerFeesPaidWidget, type LedgerFeeSpread } from "@/widgets/stellar/ledger-fees-paid";
import { LedgerParamsWidget } from "@/widgets/stellar/ledger-params";
import { LedgerSetCapacityWidget } from "@/widgets/stellar/ledger-set-capacity";
import { LedgerSupplyWidget } from "@/widgets/stellar/ledger-supply";
import { LedgerTransactionsWidget } from "@/widgets/stellar/ledger-transactions";
import { summarizeLedgerFees } from "@/lib/entity-breakdown";
import { DetailSkeleton, PageLoading, QueryError } from "./discovery-ui";
import { EntityHero, HeroIdentifier } from "./page-header";
import { CopyButton, EntityWatchButton } from "./entity-controls";
import { ScopedTransactions } from "./scoped-transactions";
import { ListTools } from "./account-tab-tools";
import { JsonRecord } from "./detail-summary";
import { useStellar } from "./stellar-provider";

const ScopedOperations = dynamic(
  () => import("./scoped-operations").then(module => module.ScopedOperations),
  { loading: () => <PageLoading /> },
);
const EffectRecords = dynamic(
  () => import("./effect-records").then(module => module.EffectRecords),
  { loading: () => <PageLoading /> },
);

interface FullLedger extends Ledger {
  prev_hash?: string;
  total_coins?: string;
  fee_pool?: string;
  max_tx_set_size?: number;
  tx_set_operation_count?: number;
}
/** The lowest, median, 90th-percentile and highest charged fee among a ledger's transactions. */
function feeSpread(rows: { hash: string; fee_charged: string }[]): LedgerFeeSpread | null {
  const fees = [...new Map(rows.map((row) => [row.hash, row.fee_charged])).values()]
    .filter((fee) => /^\d+$/.test(fee))
    .map(BigInt)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!fees.length) return null;
  const at = (quantile: number) => String(fees[Math.round(quantile * (fees.length - 1))]);
  return { min: at(0), p50: at(0.5), p90: at(0.9), max: at(1) };
}

export function LedgerDetailPage({ id, initial }: { id: string; initial?: unknown }) {
  const path = `/ledgers/${id}`;
  const sequence = parseLedgerSequence(id);
  const decode = useCallback((record: unknown) => {
    if (sequence === null || !isLedgerDetailRecord(record, sequence)) {
      throw Error("The source did not return a valid record for this ledger. Please try again.");
    }
    return record as FullLedger;
  }, [sequence]);
  const load = useCallback((fresh: boolean) => cachedRead(path, fresh, decode), [path, decode]);
  // A closed ledger can arrive with the page: it is shown at once, and read again on its usual interval.
  const [seeded] = useState(() => seededRead(path, initial, decode));
  const read = useExplorerQuery(path, load, { initial: seeded }),
    l = read.data,
    { ledgers } = useStellar(),
    params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const total = l
    ? l.successful_transaction_count + l.failed_transaction_count
    : 0;
  const feeKey = l ? `ledger-fees:${id}:${total}` : null;
  const readFees = useCallback(async (control: HistoryReadControl, fresh: boolean) => {
    const rows: Transaction[] = [];
    const seen = new Set<string>();
    // The pages the transaction list below reads: one download serves both.
    let next: string | null = ledgerTransactionCollectionPath(id);
    const readPage = controlledHistoryRead(control, path => readTransactionCollection(path, fresh));
    for (let i = 0; i < 20 && rows.length < total && next && !seen.has(next); i++) {
      seen.add(next);
      const page = await readPage(next);
      validateTransactionCollectionContinuation(rows, page._embedded.records);
      rows.push(...page._embedded.records);
      if (rows.length > total || (rows.length === total && page.has_more === true)) {
        throw Error("The fee records do not agree with the ledger transaction count.");
      }
      next = nextRecordPath(next, page);
    }
    const fees = summarizeLedgerFees(rows, total);
    return { ...fees, stroops: rows.length || total === 0 ? fees.stroops : null, spread: feeSpread(rows) };
  }, [id, total]);
  const feeLoader = useHistoryLoader(feeKey, readFees);
  const fees = useExplorerQuery(feeKey, feeLoader);
  // The close interval needs the previous ledger's close time: one cached read.
  const previousSequence = l && l.sequence > 2 ? l.sequence - 1 : null;
  const previousPath = previousSequence === null ? null : `/ledgers/${previousSequence}`;
  const loadPrevious = useCallback((fresh: boolean) => cachedRead(previousPath!, fresh, (record) => {
    if (previousSequence === null || !isLedgerCloseRecord(record, previousSequence)) {
      throw Error("The source did not return the previous ledger's close time.");
    }
    return record;
  }), [previousPath, previousSequence]);
  const previous = useExplorerQuery(previousPath, loadPrevious, { refreshInterval: 0 });
  // The header names the validator whose proposed value this ledger closed on.
  const directory = useDirectory().index;
  const leaderKey = l ? toLedRecord(l)?.leader ?? null : null;
  const leaderLabel = leaderKey ? directory?.validators.find((row) => row.address === leaderKey)?.label : undefined;
  const leader = leaderKey ? { key: leaderKey, ...describeValidator(leaderKey, ACTIVE_QUORUM_REGISTRY, leaderLabel ? new Map([[leaderKey, { label: leaderLabel, verified: false }]]) : undefined) } : null;
  const [now, setNow] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setNow(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, []);
  const tab = ["transactions", "operations", "effects", "technical"].includes(
    params.get("tab") ?? "",
  )
    ? params.get("tab")!
    : "transactions";
  const setTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", value);
    next.delete("cursor");
    next.delete("operations_cursor");
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  if (!l)
    return read.error ? (
      <div className="explorer-page min-h-svh">
        <QueryError error={read.error} retry={read.retry} />
      </div>
    ) : (
      <DetailSkeleton label="ledger" />
    );
  const hasNext = !!ledgers[0] && ledgers[0].sequence > l.sequence;
  const closed = new Date(l.closed_at);
  const interval = ledgerCloseInterval(l, previous.data);
  return (
    <div className="explorer-page">
      <EntityHero
        media={<KindTile tint="var(--ios-yellow)"><Cube20Filled /></KindTile>}
        title={`Ledger ${number(l.sequence)}`}
        badges={
          <span title="The ledger is closed and final. Whether each transaction in it succeeded is a separate matter.">
            <StatusPill tone="green">Finalized</StatusPill>
          </span>
        }
        identifier={
          <>
            <code title={`Ledger hash ${l.hash}`}>
              <HeroIdentifier value={l.hash} chars={8} />
            </code>
            <CopyButton value={l.hash} label="Copy ledger hash" subtle iconOnly />
          </>
        }
        facts={[
          <>
            Closed{" "}
            <time dateTime={l.closed_at} className="font-medium text-heading tabular-nums">
              {utcDateTime(closed.getTime())}
            </time>
            {now > 0 && Number.isFinite(closed.getTime()) && <> ({relativeTime(l.closed_at, now)})</>}
          </>,
          `Protocol ${l.protocol_version}`,
        ]}
        actions={
          <>
            <Button variant="outline" size="icon-sm" disabled={l.sequence <= 3} aria-label="Previous ledger" asChild={l.sequence > 3}>
              {l.sequence > 3 ? (
                <Link href={`/ledgers/${Math.max(3, l.sequence - 1)}`}>
                  <ArrowLeft16Regular />
                </Link>
              ) : (
                <ArrowLeft16Regular />
              )}
            </Button>
            <Button variant="outline" size="icon-sm" disabled={!hasNext} aria-label="Next ledger" asChild={hasNext}>
              {hasNext ? (
                <Link href={`/ledgers/${l.sequence + 1}`}>
                  <ArrowRight16Regular />
                </Link>
              ) : (
                <ArrowRight16Regular />
              )}
            </Button>
            <EntityWatchButton reference={{ kind: "ledger", id }} compact />
            <CopyButton label="Copy page link" iconOnly />
          </>
        }
      />
      <QueryError error={read.error} retry={read.retry} />
      <div className="shelf-grid">
        <div className="bento">
          <LedgerTransactionsWidget index={0} successful={l.successful_transaction_count} failed={l.failed_transaction_count} subtitle="Included in this ledger" />
          <LedgerAppliedWidget index={1} applied={l.operation_count} inSet={l.tx_set_operation_count ?? null} />
          <LedgerCloseWidget index={2} seconds={interval} loading={previous.loading && !previous.data} leader={leader} />
          <LedgerSetCapacityWidget index={3} capacity={ledgerCapacity(l)} protocol={l.protocol_version} />
          <LedgerFeesPaidWidget
            index={4}
            stroops={fees.data?.stroops ?? null}
            records={fees.data?.records ?? 0}
            expected={total}
            complete={!!fees.data?.complete}
            loading={!fees.data && !fees.error}
            failed={!!fees.error}
            spread={fees.data?.spread ?? null}
          />
          <LedgerChainWidget index={5} sequence={l.sequence} hash={l.hash} prevHash={typeof l.prev_hash === "string" ? l.prev_hash : undefined} hasNext={hasNext} />
          <LedgerParamsWidget index={6} latest={l} subtitle="In force when this ledger closed" maxTxSet={l.max_tx_set_size ?? null} />
          <LedgerSupplyWidget index={7} totalCoins={typeof l.total_coins === "string" ? l.total_coins : undefined} feePool={typeof l.fee_pool === "string" ? l.fee_pool : undefined} />
        </div>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs
          label="Ledger sections"
          value={tab}
          onValueChange={setTab}
          items={[
            {
              value: "transactions",
              label: "Transactions",
              badge: <Badge variant="secondary">{number(total)}</Badge>,
            },
            { value: "operations", label: "Operations" },
            { value: "effects", label: "Effects" },
            { value: "technical", label: "Raw JSON", advanced: true },
          ]}
        >
          <ListTools
            key={tab}
            tab={tab === "transactions" || tab === "operations" || tab === "effects" ? tab : "default"}
            saveTitle={`Ledger ${number(l.sequence)} ${tab}`}
          />
        </SectionTabs>
        <TabsContent value="transactions">
          <ScopedTransactions
            path={`/ledgers/${id}/transactions`}
            title="Included transactions"
          />
        </TabsContent>
        <TabsContent value="operations">
          <ScopedOperations
            path={`/ledgers/${id}/operations`}
            title="Ledger operations"
          />
        </TabsContent>
        <TabsContent value="effects">
          <EffectRecords path={`/ledgers/${id}/effects`} />
        </TabsContent>
        <TabsContent value="technical">
          <JsonRecord value={l} title="Ledger source record" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
