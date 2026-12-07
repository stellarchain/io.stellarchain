"use client";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { SectionTabs } from "./section-tabs";

import { useCallback, useMemo, type ReactNode } from "react";
import { ArrowClockwise16Regular, ArrowUpRight16Regular, Info16Regular } from "@fluentui/react-icons";
import {
  useExplorerQuery,
  useExplorerRead,
  cachedRead,
} from "@/hooks/use-explorer-query";
import { DAILY_PRICES_PATH, type Collection, type PriceDay } from "@/lib/explorer-discovery";
import { poolDirectoryRows, poolQuote } from "@/lib/pool-directory";
import {
  parsePoolDetail,
  poolReserveValues,
  poolShareAmounts,
  type PoolDetailRecord,
} from "@/lib/pool-detail";
import { parsePoolStatistics, poolStatisticsPath, poolStatisticsWindow, summarizePoolStatistics } from "@/lib/pool-statistics";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { OrionHttpError } from "@/lib/orion-error";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { number, utcDateTime } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { AssetIcon } from "./asset-icon";
import {
  CopyButton,
  EntityWatchButton,
  PersonalLabel,
} from "./entity-controls";
import { QueryError, DetailLink, PageLoading } from "./discovery-ui";
import { EntityHero, HeroIdentifier } from "./page-header";
import { feeLabel, poolLiquidity } from "./pool-directory-ui";
import { PoolReferenceChart } from "./pool-reference-chart";
import { PoolActivity, PoolActivityTools } from "./pool-activity";
import { PoolTrades } from "./pool-trades";
import { useAccountQuery } from "./account-query";
import { PoolEstimatedLiquidityWidget } from "@/widgets/stellar/pool-estimated-liquidity";
import { PoolFeeWidget } from "@/widgets/stellar/pool-fee";
import { PoolPerShareWidget } from "@/widgets/stellar/pool-per-share";
import { PoolFeesWidget } from "@/widgets/stellar/pool-fees";
import { PoolRatioWidget } from "@/widgets/stellar/pool-ratio";
import { PoolReservesWidget } from "@/widgets/stellar/pool-reserves";
import { PoolSharesWidget } from "@/widgets/stellar/pool-shares";
import { PoolTrustlinesWidget } from "@/widgets/stellar/pool-trustlines";

const utc = (value: string) =>
  Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "UTC",
      }) + " UTC"
    : "—";
const ledger = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const sections = [
  { value: "overview", label: "Overview" },
  { value: "activity", label: "Activity" },
  { value: "trades", label: "Trades" },
];

/** The pool record as evidence: identity, the ledgers it was read and last changed at, and the exact share supply. */
function PoolRecord({ pool, cexNote }: { pool: PoolDetailRecord; cexNote: string | null }) {
  const observed = ledger(pool.latest_ledger)
    ? pool.latest_ledger
    : ledger(pool.coverage?.latest_ledger)
      ? pool.coverage.latest_ledger
      : null;
  const facts: { label: string; value: ReactNode; wide?: boolean }[] = [
    { label: "Pool type", value: pool.type === "constant_product" ? "Constant product" : "Not reported" },
    ...(observed ? [{ label: "Snapshot ledger", value: <DetailLink href={`/ledgers/${observed}`}>{number(observed)}</DetailLink> }] : []),
    { label: "Last change", value: ledger(pool.last_modified_ledger) ? <DetailLink href={`/ledgers/${pool.last_modified_ledger}`}>{number(pool.last_modified_ledger)}</DetailLink> : "—" },
    { label: "Last changed at", value: <span className="tabular-nums">{utc(pool.last_modified_time)}</span> },
    { label: "LP shares · exact", value: <span className="break-all tabular-nums">{exactAssetAmount(pool.total_shares)}</span> },
    {
      label: "Pool ID",
      wide: true,
      value: (
        <span className="flex min-w-0 items-start gap-1.5">
          <span className="min-w-0 break-all font-mono text-xs leading-relaxed">{pool.id}</span>
          <CopyButton value={pool.id} label="Copy pool ID" iconOnly />
        </span>
      ),
    },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Pool details</h2>
        </CardTitle>
        <CardDescription>Identity and source evidence</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid min-w-0 gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.label} className={cn("flex min-w-0 flex-col gap-1", fact.wide && "sm:col-span-2 lg:col-span-3")}>
              <dt className="text-[0.6875rem] text-tertiary">{fact.label}</dt>
              <dd className="min-w-0 text-heading">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
      <CardFooter>
        <p className="max-w-4xl text-xs leading-relaxed text-tertiary">
          Reserve balances come from the pool record. Reference values use daily DEX observations and can differ from the pool’s reserve ratio. The last-change time records a pool state change; it is
          separate from the snapshot ledger.{cexNote && ` ${cexNote}`}
        </p>
      </CardFooter>
    </Card>
  );
}

export function PoolDetailPage({ id }: { id: string }) {
  const { params, change } = useAccountQuery();
  const tab = sections.find(section => section.value === params.get("tab"))?.value ?? "overview";
  const setTab = (value: string) => change({ tab: value === "overview" ? null : value });
  const path = "/liquidity_pools/" + encodeURIComponent(id);
  const loader = useCallback(async (fresh: boolean) => {
    try {
      return { pool: await cachedRead(path, fresh, raw => parsePoolDetail(raw, id)) };
    } catch (error) {
      // A confirmed absence supersedes the last pool snapshot.
      if (error instanceof OrionHttpError && error.status === 404) return { notFound: error.message };
      throw error;
    }
  }, [path, id]);
  const read = useExplorerQuery(path, loader);
  const pool = read.data?.pool;
  const notFound = read.data?.notFound;
  const loadStatistics = useCallback((fresh: boolean) => {
    const request = { id, ...poolStatisticsWindow(Date.now()) };
    return cachedRead(poolStatisticsPath(request), fresh, value => parsePoolStatistics(value, request));
  }, [id]);
  const statistics = useExplorerQuery(pool ? `${path}/statistics` : null, loadStatistics, { refreshInterval: 300000 });
  const fees = useMemo(
    () => pool && statistics.data ? summarizePoolStatistics(statistics.data, pool.reserves.map(reserve => reserve.asset)) : undefined,
    [pool, statistics.data],
  );
  const prices = useExplorerRead<Collection<PriceDay>>(
    notFound ? null : DAILY_PRICES_PATH,
  );
  const cex = useCexLatest(!notFound);
  const xlmUsd = cex.data?.quote.usd.price ?? null;
  const quote = useMemo(
    () => poolQuote(prices.data?._embedded.records ?? []),
    [prices.data],
  );
  const row = useMemo(
    () => (pool ? poolDirectoryRows([pool], quote, xlmUsd)[0] : null),
    [pool, quote, xlmUsd],
  );
  const reserveValues = useMemo(
    () => (pool ? poolReserveValues(pool, quote, xlmUsd) : { values: [], shares: [] }),
    [pool, quote, xlmUsd],
  );
  const trustlineCount = row?.trustlines == null ? 0 : Number(row.trustlines);
  const perTrustline = row?.liquidity != null && trustlineCount > 0 ? row.liquidity / trustlineCount : null;
  const reference = { kind: "pool" as const, id };
  const refresh = () => {
    read.retry();
    prices.retry();
    cex.retry();
    statistics.retry();
  };
  return (
    <div className="explorer-page">
      <QueryError error={notFound ?? read.error} retry={read.retry} />
      <QueryError error={cex.error} retry={cex.retry} />
      {!pool ? (
        <>
          {!notFound && !read.error && (
            <PageLoading label="pool details" />
          )}
        </>
      ) : (
        <>
          <EntityHero
            media={
              <div aria-hidden="true" className="flex shrink-0 [&>*+*]:-ml-3">
                {pool.reserves.map((reserve) => (
                  <AssetIcon key={reserve.asset} asset={reserve.asset} className="size-12 ring-2 ring-widget-page" />
                ))}
              </div>
            }
            title={row?.pair}
            badges={<Badge variant="secondary">{feeLabel(pool.fee_bp)} fee</Badge>}
            kind="Liquidity pool"
            identifier={
              <>
                <HeroIdentifier value={pool.id} chars={8} />
                <CopyButton value={pool.id} label="Copy pool ID" subtle iconOnly />
              </>
            }
            facts={pool.type === "constant_product" ? "Constant product" : undefined}
            actions={
              <>
                <EntityWatchButton reference={reference} compact />
                <PersonalLabel reference={reference} compact />
                <CopyButton label="Copy page link" iconOnly />
                <Button variant="ghost" size="sm" asChild>
                  <a href={`${ORION_ORIGIN}/liquidity_pools/${id}`} target="_blank" rel="noreferrer">
                    API
                    <ArrowUpRight16Regular data-icon="inline-end" />
                  </a>
                </Button>
              </>
            }
          />
          {(pool.coverage?.state_fresh === false ||
            pool.coverage?.complete === false) && (
            <Alert>
              <Info16Regular />
              <AlertTitle>Limited source coverage</AlertTitle>
              <AlertDescription>
                The source does not confirm a complete, current pool snapshot.
                The balances below are the reported values.
              </AlertDescription>
            </Alert>
          )}
          {/* The board: the reserves lead, the four headline figures sit beside them, and the reference price closes it. */}
          <div role="region" aria-label="Pool snapshot" className="shelf-grid">
            <div className="bento">
              <PoolReservesWidget index={0} reserves={pool.reserves} values={reserveValues.values} shares={reserveValues.shares} />
              <PoolEstimatedLiquidityWidget index={1} liquidity={row?.liquidity ?? null} reserves={pool.reserves} values={reserveValues.values} loading={prices.loading || cex.loading} />
              <PoolFeeWidget index={2} feeBp={pool.fee_bp} />
              <PoolTrustlinesWidget
                index={3}
                value={row?.trustlines == null ? null : Number(row.trustlines)}
                note={perTrustline === null ? "Not unique accounts" : `≈ $${poolLiquidity(perTrustline)} per trustline`}
                loading={false}
              />
              <PoolSharesWidget index={4} shares={pool.total_shares} liquidity={row?.liquidity ?? null} />
              <PoolRatioWidget index={5} reserves={pool.reserves} ratio={row?.ratio ?? null} />
              <PoolPerShareWidget index={6} reserves={pool.reserves} perShare={poolShareAmounts(pool)} />
              <PoolReferenceChart index={7} base={pool.reserves[0].asset} counter={pool.reserves[1].asset} className="col-span-(--xl-span) row-span-2 @min-[1256px]:col-span-6" />
              <PoolFeesWidget index={8} data={fees} loading={statistics.loading} error={statistics.error} retry={statistics.retry} />
            </div>
          </div>
          <Tabs value={tab} onValueChange={setTab}>
            <SectionTabs
              label="Pool sections"
              value={tab}
              onValueChange={setTab}
              items={sections}
            >
              {tab === "activity" ? (
                <PoolActivityTools saveTitle={`${row?.pair ?? "Pool"} activity`} />
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Refresh snapshot"
                      disabled={read.refreshing || prices.refreshing || statistics.refreshing}
                      onClick={refresh}
                    >
                      <ArrowClockwise16Regular
                        className={cn(
                          (read.refreshing || prices.refreshing) && "animate-spin",
                        )}
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Refresh snapshot</TooltipContent>
                </Tooltip>
              )}
            </SectionTabs>
            <TabsContent value="overview">
              <PoolRecord
                pool={pool}
                cexNote={cex.data ? `Orion CEX XLM/USD observed ${utcDateTime(cex.data.quote.usd.last_updated_at)}${cex.quoteStale ? " · stale reference" : ""}.` : null}
              />
            </TabsContent>
            <TabsContent value="activity">
              <PoolActivity id={id} />
            </TabsContent>
            <TabsContent value="trades">
              <PoolTrades id={id} base={pool.reserves[0].asset} counter={pool.reserves[1].asset} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
