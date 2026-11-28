"use client";
import { Cube20Filled } from "@fluentui/react-icons";
import { KindTile } from "./entity-name";
import { SectionTabs } from "./section-tabs";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  cachedRead,
  useExplorerRead,
  useExplorerQuery,
} from "@/hooks/use-explorer-query";
import { useDirectory } from "@/hooks/use-directory";
import { readCloseValue } from "@/lib/ledger-close-value";
import { ledgerCapacity } from "@/lib/ledger-capacity";
import { QUORUM_REGISTRY } from "@/lib/quorum-registry";
import { describeValidator } from "@/lib/validators";
import { type Ledger, type Transaction, number, relativeTime } from "@/lib/stellar-model";
import { StatusPill } from "@/widgets/stellar/_parts";
import { LedgerAppliedWidget } from "@/widgets/stellar/ledger-applied";
import { LedgerChainWidget } from "@/widgets/stellar/ledger-chain";
import { LedgerCloseWidget } from "@/widgets/stellar/ledger-close";
import { LedgerFeesPaidWidget, type LedgerFeeSpread } from "@/widgets/stellar/ledger-fees-paid";
import { LedgerParamsWidget } from "@/widgets/stellar/ledger-params";
import { LedgerSetCapacityWidget } from "@/widgets/stellar/ledger-set-capacity";
import { LedgerSupplyWidget } from "@/widgets/stellar/ledger-supply";
import { LedgerTransactionsWidget } from "@/widgets/stellar/ledger-transactions";
import { type Collection } from "@/lib/explorer-discovery";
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

export function LedgerDetailPage({ id }: { id: string }) {
  const read = useExplorerRead<FullLedger>(`/ledgers/${id}`),
    l = read.data,
    { ledgers } = useStellar(),
    params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const total = l
    ? l.successful_transaction_count + l.failed_transaction_count
    : 0;
  const feeLoader = useCallback(async () => {
    const rows: Transaction[] = [];
    let cursor = "";
    const seen = new Set<string>();
    for (let i = 0; i < 20 && rows.length < total; i++) {
      const page = await cachedRead<
        Collection<Transaction> & { has_more?: boolean }
      >(
        `/ledgers/${id}/transactions?limit=200&order=desc&include_failed=true${cursor ? `&cursor=${cursor}` : ""}`,
      );
      const next = page._embedded.records;
      rows.push(...next);
      if (page.has_more === false || next.length < 200) break;
      cursor = next.at(-1)!.paging_token;
      if (seen.has(cursor)) break;
      seen.add(cursor);
    }
    return { ...summarizeLedgerFees(rows, total), spread: feeSpread(rows) };
  }, [id, total]);
  const fees = useExplorerQuery(
    l ? `ledger-fees:${id}:${total}` : null,
    feeLoader,
  );
  // The close interval needs the previous ledger's close time: one cached read.
  const previous = useExplorerRead<FullLedger>(l && l.sequence > 2 ? `/ledgers/${l.sequence - 1}` : null, { refreshInterval: 0 });
  // The header names the validator whose proposed value this ledger closed on.
  const directory = useDirectory().index;
  const leaderKey = l?.header_xdr ? (readCloseValue(l.header_xdr)?.leader ?? null) : null;
  const leaderLabel = leaderKey ? directory?.validators.find((row) => row.address === leaderKey)?.label : undefined;
  const leader = leaderKey ? { key: leaderKey, ...describeValidator(leaderKey, QUORUM_REGISTRY, leaderLabel ? new Map([[leaderKey, { label: leaderLabel, verified: false }]]) : undefined) } : null;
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
  const before = previous.data && previous.data.sequence === l.sequence - 1 ? Date.parse(previous.data.closed_at) : NaN;
  const interval = Number.isFinite(before) && Number.isFinite(closed.getTime()) && closed.getTime() > before ? (closed.getTime() - before) / 1000 : null;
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
              {closed.toLocaleString("en-GB", { timeZone: "UTC" })} UTC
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
                  <ArrowLeft />
                </Link>
              ) : (
                <ArrowLeft />
              )}
            </Button>
            <Button variant="outline" size="icon-sm" disabled={!hasNext} aria-label="Next ledger" asChild={hasNext}>
              {hasNext ? (
                <Link href={`/ledgers/${l.sequence + 1}`}>
                  <ArrowRight />
                </Link>
              ) : (
                <ArrowRight />
              )}
            </Button>
            <EntityWatchButton reference={{ kind: "ledger", id }} compact />
            <CopyButton label="Share ledger" iconOnly />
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
          <LedgerChainWidget index={5} sequence={l.sequence} hash={l.hash} prevHash={l.prev_hash} hasNext={hasNext} />
          <LedgerParamsWidget index={6} latest={l} subtitle="In force when this ledger closed" maxTxSet={l.max_tx_set_size ?? null} />
          <LedgerSupplyWidget index={7} totalCoins={l.total_coins} feePool={l.fee_pool} />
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
