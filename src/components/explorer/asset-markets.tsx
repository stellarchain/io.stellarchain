"use client";

import { createContext, memo, Suspense, useCallback, useContext, useMemo, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowClockwise16Regular,
  ArrowDown16Regular,
  ArrowRight16Regular,
  ArrowUp16Regular,
  ChevronDown16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { useMarketTrend } from "@/hooks/use-market-trend";
import { useSeen } from "@/hooks/use-seen";
import { assetMarketsPath, globalMarketsPath, marketMatchesAssetFilter, marketLiquidity, marketReferenceVolume, marketSnapshotKey, marketTrendChange, MARKET_SORT_KEYS, parseAssetMarkets, parseAssetMarketPools,
  validateAssetMarketPages, formatMarketDecimal, selectedMarketVolume, sortAssetMarkets,
  type AssetMarket, type AssetMarketPage, type MarketOrder, type MarketAssetFilter, type MarketSort } from "@/lib/asset-markets";
import { marketHref, marketLabel } from "@/lib/market-identity";
import { poolDirectoryPath } from "@/lib/pool-directory-read";
import { sumUnsignedDecimals } from "@/lib/unsigned-decimal";
import { assetCode } from "@/lib/explorer-discovery";
import { entityHref, number, shorten, compact } from "@/lib/stellar-model";
import { marketDisplayChange, marketVenue } from "@/lib/market-detail";
import { METRIC_SKELETON, METRIC_VALUE } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";
import { useAccountQuery } from "./account-query";
import { PageLoading, PageTitle } from "./discovery-ui";
import { ListSearch, ListToolbar, SelectField, SortSelect, TabFilters, ViewMenu } from "./list-toolbar";
import { RecordFeed, RecordEmpty, RecordStatus } from "./record-feed";
import { RecordContinuation } from "./infinite-scroll";
import { FACT_LINK, FactTime, RowDetails } from "./row-details";
import { SectionTabs } from "./section-tabs";
import { MarketDepthCell, ROW_LOOK_AHEAD } from "./market-depth";
import { MarketHighlights } from "./market-highlights";
import { MarketPairIdentity, PoolPairIdentity, MarketCoverage, MarketChange, RangeBar, TrendLine } from "./market-ui";
import { useStellar } from "./stellar-provider";

const MARKET_SORTS = [
  ["volume:desc", "Highest volume"],
  ["volume:asc", "Lowest volume"],
  ["trades:desc", "Most trades"],
  ["trades:asc", "Fewest trades"],
  ["change:desc", "Biggest gain"],
  ["change:asc", "Biggest loss"],
  ["liquidity:desc", "Most liquidity"],
  ["liquidity:asc", "Least liquidity"],
  ["pair:asc", "Pair name"],
  ["pair:desc", "Pair name Z–A"],
] as const;
const ASSET_FILTERS: readonly (readonly [MarketAssetFilter, string])[] = [["all", "All"], ["xlm", "XLM"], ["usdc", "USDC"], ["other", "Other"]];
const DAY = 86400000;
const defaultOrder = (sort: MarketSort): MarketOrder => sort === "pair" ? "asc" : "desc";
const MarketTrendDayContext = createContext(0);

/** Publish the UTC day boundary only to the sparkline cells. */
function MarketTrendDay({ children }: { children: ReactNode }) {
  const { now } = useStellar();
  return <MarketTrendDayContext.Provider value={Math.floor(now / DAY) * DAY}>{children}</MarketTrendDayContext.Provider>;
}

function useMarketPairs(id?: string, preview = false) {
  const read = useCallback((path: string, fresh?: boolean) => cachedRead(path, fresh, raw => parseAssetMarkets(raw, id, path)), [id]);
  let path: string | null = null;
  try { path = id === undefined ? globalMarketsPath() : assetMarketsPath(id, preview ? 5 : 50); } catch { /* Invalid URLs must not start market reads. */ }
  const markets = useInfiniteExplorerRead<AssetMarketPage>(path, {
    read, live: false, validateNext: validateAssetMarketPages, snapshotKey: marketSnapshotKey,
  });
  const data = markets.data;
  const totals = useMemo(() => {
    const loaded = data?._embedded.records ?? [];
    const assetVolumes = id ? loaded.map(row => selectedMarketVolume(row, id)) : null;
    const volumes = assetVolumes ?? loaded.map(marketReferenceVolume);
    const knownVolumes = volumes.filter((value): value is string | number => value !== null);
    const knownTotal = knownVolumes.reduce<number>((sum, value) => sum + Number(value), 0);
    const volume = assetVolumes ? sumUnsignedDecimals(assetVolumes) : null;
    const trades = sumUnsignedDecimals(loaded.map(row => row.trades_24h === null ? null : String(row.trades_24h)));
    return { loaded, knownTotal, volume, trades, quoted: knownVolumes.length };
  }, [data, id]);
  return { path, markets, ...totals };
}

export function StellarMarkets() {
  const pairs = useMarketPairs();
  const { markets, loaded, knownTotal, quoted, trades } = pairs;
  return <section className="explorer-page market-directory" aria-label="Stellar markets">
    <PageTitle accent="as they trade" description="Trading pairs and liquidity pools on the Stellar DEX. The board reads the pairs loaded below over a rolling 24 hours.">Stellar markets</PageTitle>
    <MarketHighlights rows={loaded} totalMarkets={markets.data?.total_markets} volume={quoted ? knownTotal : null} quoted={quoted} trades={trades} loading={markets.loading} />
    <Suspense fallback={<PageLoading label="market filters and results" />}>
      <MarketViews pairs={pairs} />
    </Suspense>
  </section>;
}

export function AssetMarkets({ id, preview = false }: { id: string; preview?: boolean }) {
  const pairs = useMarketPairs(id, preview);
  if (!pairs.path) return <RecordEmpty title="Asset identity unavailable" description="Choose XLM or a complete asset code and issuer to view its Stellar markets." />;
  return <section className="explorer-page" aria-label="Asset markets">
    <MarketViews pairs={pairs} id={id} preview={preview} />
  </section>;
}

function MarketViews({ pairs, id, preview = false }: {
  pairs: ReturnType<typeof useMarketPairs>;
  id?: string;
  preview?: boolean;
}) {
  const { markets, loaded, knownTotal, volume, trades } = pairs;
  const { params, change } = useAccountQuery();
  const query = preview ? "" : (params.get("market_q") ?? "").trim().toLowerCase();
  const view = params.get("market_view") === "pools" ? "pools" : "pairs";
  const defaultSort: MarketSort = id ? "trades" : "volume";
  const requestedSort = params.get("market_sort") as MarketSort | null;
  const sort = requestedSort && MARKET_SORT_KEYS.includes(requestedSort) ? requestedSort : defaultSort;
  const requestedOrder = params.get("market_order");
  const order: MarketOrder = requestedOrder === "asc" || requestedOrder === "desc" ? requestedOrder : defaultOrder(sort);
  const requestedAssetFilter = params.get("market_quote") as MarketAssetFilter | null;
  const assetFilter: MarketAssetFilter = !id && requestedAssetFilter && ASSET_FILTERS.some(([group]) => group === requestedAssetFilter) ? requestedAssetFilter : "all";
  const selectedVenue = params.get("market_venue") ?? "all";
  const setSort = (next: MarketSort, nextOrder?: MarketOrder) => {
    const resolved = nextOrder ?? defaultOrder(next);
    change({ market_sort: next === defaultSort ? null : next, market_order: resolved === defaultOrder(next) ? null : resolved });
  };
  const matched = loaded.filter(row => (preview || selectedVenue === "all" || row.venue === selectedVenue)
    && [row.base_asset, row.counter_asset, row.venue].some(value => value.toLowerCase().includes(query)));
  const assetCounts = Object.fromEntries(ASSET_FILTERS.map(([group]) => [group, matched.filter(row => marketMatchesAssetFilter(row, group)).length]));
  const rows = sortAssetMarkets(matched.filter(row => marketMatchesAssetFilter(row, assetFilter)), id, preview ? "trades" : sort, preview ? undefined : order);
  const venues = [...new Set(loaded.map(row => row.venue))];
  const unit = id ? assetCode(id) : "XLM";
  // Orion reports TVL for few pairs: a column with no reported value is hidden
  // and said so in the note, never filled with zeros.
  const liquidityKnown = loaded.some(row => marketLiquidity(row) !== null);
  const sortOptions = liquidityKnown || sort === "liquidity" ? MARKET_SORTS : MARKET_SORTS.filter(([value]) => !value.startsWith("liquidity:"));
  const filtered = !!query || selectedVenue !== "all" || assetFilter !== "all";
  const sortHeader = { sort, order, onSort: setSort, enabled: !preview };
  const pairFeed = <MarketTrendDay><RecordFeed label={id ? "Asset trading pairs" : "Stellar trading pairs"} loading={markets.loading} busy={markets.loading || markets.loadingMore}
    loadingLabel="Loading asset markets" count={rows.length}
    controls={preview ? (markets.data ? <MarketCoverage page={markets.data} /> : undefined) : <>
      {!id && <ToggleGroup type="single" variant="outline" size="sm" value={assetFilter} onValueChange={value => value && change({ market_quote: value === "all" ? null : value })} aria-label="Asset in pair">
        {ASSET_FILTERS.map(([group, label]) => <ToggleGroupItem key={group} value={group}>{label}<span className="font-normal tabular-nums text-muted-foreground">{markets.data ? number(assetCounts[group]) : "—"}</span></ToggleGroupItem>)}
      </ToggleGroup>}
      <span className="tabular-nums">{markets.data ? `${number(rows.length)} shown · ${number(loaded.length)} loaded` : "Loading markets…"}</span>
      <MarketCoverage page={markets.data} />
    </>}
    actions={preview ? undefined : <SortSelect label="Sort loaded markets" value={`${sort}:${order}`} onChange={value => { const [next, direction] = value.split(":"); setSort(next as MarketSort, direction as MarketOrder); }} options={sortOptions} />}
    notice={<RecordStatus label="markets" error={markets.error} retry={markets.retry} stale={markets.stale} />}
    empty={markets.error ? undefined : <RecordEmpty filtered={filtered} title={filtered ? "No matching loaded markets" : "No markets in this index"}
      description="Search the loaded pairs or load more markets. Classic liquidity pools are listed in the Pools view." />}
    summary={markets.data && `${number(loaded.length)}${markets.data.total_markets !== undefined ? " of " + number(markets.data.total_markets) : ""} indexed markets loaded`}
    more={!preview && markets.data ? <RecordContinuation read={markets} count={rows.length} label="markets" auto={false} disabled={markets.refreshing} /> : undefined}
    note={`Volume bars compare known ${unit} volumes in loaded rows and are rounded; inspect a row for exact amounts. Depth bars weigh bids (−2%, green) against asks (+2%, red) in each pair’s quote asset, measured as rows come on screen. ${liquidityKnown ? "Liquidity is source-reported TVL, not a score." : "No loaded market reports liquidity (TVL), so that column is hidden."} 7-day lines show daily average prices from classic Stellar DEX trades.`}>
    <Table aria-label={id ? "Asset market pairs" : "Stellar market pairs"} className="table-fixed">
      <TableHeader><TableRow>
        <TableHead className="w-9 pl-3 text-xs">#</TableHead>
        <SortableHead column="pair" label="Pairs" align="left" {...sortHeader} />
        <TableHead className="w-[44%] whitespace-normal text-right sm:w-40">Price</TableHead>
        <SortableHead column="change" label="24h" className="hidden w-20 md:table-cell" {...sortHeader} />
        <TableHead className="hidden w-28 whitespace-normal text-right xl:table-cell">24h range</TableHead>
        <SortableHead column="volume" label="Volume" unit={`24h · ${unit}`} className="hidden w-28 sm:table-cell" {...sortHeader} />
        <SortableHead column="trades" label="Trades" className="hidden w-[4.5rem] lg:table-cell" {...sortHeader} />
        {liquidityKnown && <SortableHead column="liquidity" label="Liquidity" unit="XLM" title="Pair TVL in XLM, when reported by Orion. Unreported is not zero." className="hidden w-20 lg:table-cell" {...sortHeader} />}
        <TableHead className="hidden w-28 whitespace-normal text-right lg:table-cell" title="Order-book notional in each pair’s price unit: bids within 2% below the midpoint (left, green) and asks within 2% above it (right, red).">
          <span>Depth<span className="block text-xs font-normal text-muted-foreground">−2% · +2%</span></span>
        </TableHead>
        <TableHead className="hidden w-24 whitespace-normal text-right xl:table-cell">Last 7 days</TableHead>
        <TableHead className="w-10"><span className="sr-only">Inspect</span></TableHead>
      </TableRow></TableHeader>
      {rows.map((row, index) => {
        const rowVolume = id ? selectedMarketVolume(row, id) : marketReferenceVolume(row);
        return <MarketRow key={row.id} row={row} rank={index + 1} asset={id} liquidityColumn={liquidityKnown}
          share={rowVolume !== null && knownTotal > 0 ? Number(rowVolume) / knownTotal * 100 : null} />;
      })}
    </Table>
  </RecordFeed></MarketTrendDay>;
  const setView = (value: string) => change({ market_view: value === "pairs" ? null : value });
  // Asset pages keep a compact activity strip; the global page shows highlights.
  const pairsSummary = id ? <>
    <Card role="region" aria-label="Loaded market activity" className="hidden gap-0 py-0 sm:flex"><dl className="grid grid-cols-3 divide-x">
      {[{ label: "Indexed pairs", value: markets.data?.total_markets === undefined ? "—" : number(markets.data.total_markets), note: `${number(loaded.length)} loaded`, exact: undefined },
        { label: "Trades · loaded pairs", value: trades === null ? "—" : compact(Number(trades)), note: "Rolling 24 hours", exact: trades },
        { label: `Volume · ${unit}`, value: volume === null ? "—" : compact(Number(volume)), note: "Loaded pairs · 24h", exact: volume }].map(item => <div key={item.label} className="flex min-w-0 flex-col gap-2 p-(--card-spacing)">
        <dt className="text-xs text-muted-foreground">{item.label}</dt><dd className="flex min-w-0 flex-col gap-1"><span title={item.exact ? formatMarketDecimal(item.exact) : undefined} className={cn("break-all", METRIC_VALUE)}>{markets.loading ? <Skeleton className={METRIC_SKELETON} /> : item.value}</span><span className="text-xs text-muted-foreground">{item.note}</span></dd>
      </div>)}
    </dl></Card>
    {markets.data && <p className="text-xs leading-relaxed text-muted-foreground sm:hidden">{markets.data.total_markets === undefined ? `${number(loaded.length)} loaded pairs` : `${number(markets.data.total_markets)} indexed pairs`} · {trades === null ? "Trade count unavailable" : `${compact(Number(trades))} trades`} · {volume === null ? "Volume unavailable" : `${compact(Number(volume))} ${unit}`}<br />Loaded pair activity · rolling 24 hours</p>}
  </> : null;
  if (preview && id) return <>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h2 className="text-base font-medium">Markets on Stellar</h2>
        <p className="hidden max-w-2xl text-sm text-muted-foreground sm:block">Explore {assetCode(id)} pairs and pools. Inspect order books, recent trades and reserves.</p>
      </div>
      <Button variant="outline" size="sm" asChild><Link href={entityHref({ kind: "asset", id }) + "/pairs"} prefetch={false}>View all markets<ArrowRight16Regular data-icon="inline-end" /></Link></Button>
    </header>
    {pairFeed}
  </>;
  return <Tabs value={view} onValueChange={setView} className="min-w-0">
      <SectionTabs label="Market types" value={view} onValueChange={setView} items={[{ value: "pairs", label: "Trading pairs" }, { value: "pools", label: "Liquidity pools" }]}>
        <ListToolbar>
          <ListSearch label="Search asset markets" placeholder="Pair, issuer or pool…" value={params.get("market_q") ?? ""} onChange={value => change({ market_q: value || null })} />
          {view === "pairs" && venues.length > 1 && <TabFilters noun="markets" title="Market filters" active={selectedVenue === "all" ? 0 : 1} onReset={() => change({ market_venue: null })} note="Filters apply to loaded markets.">
            <SelectField id="market-venue" label="Market venue" value={selectedVenue} onChange={value => change({ market_venue: value === "all" ? null : value })} options={[["all", "All venues"], ...venues.map((value): [string, string] => [value, marketVenue(value)])]} />
          </TabFilters>}
          {view === "pairs" && <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label="Refresh markets" onClick={markets.retry} disabled={markets.refreshing}><ArrowClockwise16Regular className={cn(markets.refreshing && "animate-spin")} /></Button></TooltipTrigger><TooltipContent>Refresh markets</TooltipContent></Tooltip>}
          {/* On an asset page the asset's own tab row already carries the ⋯ menu. */}
          {!id && <ViewMenu saveTitle="Stellar markets" />}
        </ListToolbar>
      </SectionTabs>
      <TabsContent value="pairs" className="explorer-page">{pairsSummary}{pairFeed}</TabsContent>
      <TabsContent value="pools"><AssetPoolMarkets id={id} query={query} /></TabsContent>
  </Tabs>;
}

/** Column header that sorts the loaded markets; a second click flips the direction. */
function SortableHead({ column, label, unit, title, align = "right", className, sort, order, onSort, enabled }: {
  column: MarketSort; label: string; unit?: string; title?: string; align?: "left" | "right"; className?: string;
  sort: MarketSort; order: MarketOrder; onSort: (sort: MarketSort, order?: MarketOrder) => void; enabled: boolean;
}) {
  const active = enabled && sort === column;
  const content = <><span>{label}{unit && <span className="block text-xs font-normal text-muted-foreground">{unit}</span>}</span>
    {active && (order === "asc" ? <ArrowUp16Regular aria-hidden="true" className="size-3 shrink-0" /> : <ArrowDown16Regular aria-hidden="true" className="size-3 shrink-0" />)}</>;
  return <TableHead title={title} aria-sort={active ? order === "asc" ? "ascending" : "descending" : undefined}
    className={cn("whitespace-normal", align === "right" ? "text-right" : "text-left", className)}>
    {enabled ? <button type="button" onClick={() => onSort(column, active ? order === "asc" ? "desc" : "asc" : undefined)}
      className={cn("inline-flex min-h-6 items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", align === "right" && "ml-auto text-right", active ? "text-foreground" : "text-muted-foreground")}>
      {content}
    </button> : content}
  </TableHead>;
}

/** Lazily read 7D line: only once the cell has a box on screen (hidden below xl). */
function TrendCell({ row }: { row: AssetMarket }) {
  const trendDay = useContext(MarketTrendDayContext);
  const [cell, visible] = useSeen<HTMLSpanElement>(ROW_LOOK_AHEAD);
  const trend = useMarketTrend(row, visible, trendDay);
  const pair = marketLabel({ base: row.base_asset, counter: row.counter_asset });
  const change = trend.trend ? marketTrendChange(trend.trend.points) : null;
  return <span ref={cell} className="flex min-h-6 items-center justify-end">
    {!trend.supported ? <span className="text-xs text-muted-foreground" title="7-day history covers classic Stellar DEX trades">—</span>
      : trend.trend ? <TrendLine trend={trend.trend} label={`${pair} last 7 days${change === null ? "" : `, ${marketDisplayChange(change)}`}${trend.trend.complete ? "" : "; coverage incomplete"}`} />
      : trend.error ? <span className="text-xs text-muted-foreground" title={trend.error}>—</span>
      // The line's own box with only its baseline: the line draws in place when the read lands.
      : <span aria-hidden="true" className="flex h-6 w-20 items-center"><span className="h-px w-full bg-fill-secondary" /></span>}
  </span>;
}

const MarketRow = memo(function MarketRow({ row, rank, asset, share, liquidityColumn }: { row: AssetMarket; rank: number; asset?: string; share: number | null; liquidityColumn: boolean }) {
  const pair = marketLabel({ base: row.base_asset, counter: row.counter_asset });
  const exactVolume = asset ? selectedMarketVolume(row, asset) : null;
  const volume = asset ? exactVolume === null ? null : Number(exactVolume) : marketReferenceVolume(row);
  const liquidity = marketLiquidity(row);
  return <Collapsible asChild><TableBody className="group/market border-b last:border-0">
    <TableRow data-slot="asset-market-row" className="group-data-[state=open]/market:bg-fill-quaternary [&>td]:py-2">
      <TableCell className="pl-3 text-xs tabular-nums text-muted-foreground">{rank}</TableCell>
      <TableCell className="whitespace-normal"><MarketPairIdentity row={row} /></TableCell>
      <TableCell className="whitespace-normal text-right" title={`${formatMarketDecimal(row.price)} ${assetCode(row.counter_asset)} per ${assetCode(row.base_asset)}`}>
        <span className="break-all font-mono text-xs font-medium text-heading tabular-nums">{formatMarketDecimal(row.price)}</span>
        <span className="ml-1 hidden text-[0.6875rem] text-muted-foreground sm:inline">{assetCode(row.counter_asset)}</span>
        <span className="block md:hidden"><MarketChange value={row.price_change_24h_pct} /></span>
      </TableCell>
      <TableCell className="hidden text-right md:table-cell"><MarketChange value={row.price_change_24h_pct} /></TableCell>
      <TableCell className="hidden xl:table-cell"><RangeBar row={row} /></TableCell>
      <TableCell className="hidden whitespace-normal text-right sm:table-cell">{volume === null ? <span className="text-muted-foreground" title="No priced volume for this pair">—</span> : <span className="ml-auto flex w-full max-w-24 flex-col items-end gap-1" title={`${exactVolume === null ? `Approximate XLM reference volume: ${volume}` : formatMarketDecimal(exactVolume)}${share === null ? "" : ` · ${share.toFixed(2)}% of known loaded volume`}`}>
        <span className="font-mono text-xs leading-4 tabular-nums">≈ {compact(volume)}</span>
        {share !== null && <span aria-hidden="true" className="h-[3px] w-full overflow-hidden rounded-full bg-fill-secondary"><span className="block h-full rounded-full bg-ios-blue" style={{ width: `${Math.max(share, 1)}%` }} /></span>}
      </span>}</TableCell>
      <TableCell className="hidden text-right font-mono text-xs tabular-nums lg:table-cell">{row.trades_24h === null ? <span className="text-muted-foreground">—</span> : number(row.trades_24h)}</TableCell>
      {liquidityColumn && <TableCell className="hidden text-right font-mono text-xs tabular-nums lg:table-cell">{liquidity === null ? <span title="Orion has not reported pair liquidity. This is not zero." aria-label="Liquidity unavailable" className="text-muted-foreground">—</span> : <span title={`Reported TVL: ${row.tvl_xlm} XLM`}>≈ {compact(liquidity)}</span>}</TableCell>}
      <TableCell className="hidden text-right lg:table-cell"><MarketDepthCell row={row} /></TableCell>
      <TableCell className="hidden xl:table-cell"><TrendCell row={row} /></TableCell>
      <TableCell className="px-1"><CollapsibleTrigger asChild><Button variant="ghost" size="icon-xs" aria-label={`Inspect market ${pair}`}><ChevronDown16Regular aria-hidden="true" className="transition-transform group-data-[state=open]/market:rotate-180" /></Button></CollapsibleTrigger></TableCell>
    </TableRow>
    <CollapsibleContent asChild><TableRow className="hover:bg-transparent"><TableCell colSpan={11} className="whitespace-normal px-3 pt-1 pb-3"><RowDetails label="Market observation" href={marketHref(row.base_asset, row.counter_asset)} linkLabel="Full market" facts={[
      { label: "Venue", value: <Badge variant="outline">{marketVenue(row.venue)}</Badge> },
      { label: "Base asset", value: <code className="break-all">{row.base_asset}</code> },
      { label: "Counter asset", value: <code className="break-all">{row.counter_asset}</code> },
      { label: "Base volume · 24h", value: <span className="font-mono tabular-nums">{formatMarketDecimal(row.base_volume_24h)}</span> },
      { label: "Counter volume · 24h", value: <span className="font-mono tabular-nums">{formatMarketDecimal(row.counter_volume_24h)}</span> },
      { label: "24h open · high · low", value: <span className="break-all font-mono tabular-nums">{[row.open_24h, row.high_24h, row.low_24h].map(formatMarketDecimal).join(" · ")}</span> },
      { label: `Depth · −2% / +2% · ${assetCode(row.counter_asset)}`, value: <MarketDepthCell row={row} /> },
      { label: "Liquidity TVL · XLM", value: row.tvl_xlm === null ? <span className="text-tertiary">Unavailable</span> : <span className="font-mono tabular-nums">{String(row.tvl_xlm)}</span> },
      { label: "Trades · 24h", value: row.trades_24h === null ? <span className="text-tertiary">Unavailable</span> : <span className="tabular-nums">{number(row.trades_24h)}</span> },
      { label: "Observed", value: row.observed_at ? <FactTime value={row.observed_at} /> : <span className="text-tertiary">Unavailable</span> },
      { label: "Source ledger", value: row.source_ledger === null ? <span className="text-tertiary">Unavailable</span> : <Link href={`/ledgers/${row.source_ledger}`} prefetch={false} className={FACT_LINK}>{number(row.source_ledger)}</Link> },
    ]} /></TableCell></TableRow></CollapsibleContent>
  </TableBody></Collapsible>;
});
function AssetPoolMarkets({ id, query }: { id?: string; query: string }) {
  const read = useCallback((path: string, fresh = false) => cachedRead(path, fresh, value => parseAssetMarketPools(value, path)), []);
  const pools = useInfiniteExplorerRead(poolDirectoryPath(50, id), { read, live: false });
  const loaded = pools.data?._embedded.records ?? [];
  const rows = loaded.filter(pool => [pool.id, ...pool.reserves.map(reserve => reserve.asset)].some(value => value.toLowerCase().includes(query)));
  return <section className="flex min-w-0 flex-col gap-3" aria-label="Asset pool markets">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex flex-col gap-0.5"><h3 className="text-[0.8125rem] font-semibold text-heading">Liquidity pool markets</h3><p className="text-[0.6875rem] text-tertiary">Classic pools, including pairs without recent indexed trades.</p></div><Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Refresh pools" onClick={pools.retry} disabled={pools.refreshing}><ArrowClockwise16Regular className={cn(pools.refreshing && "animate-spin")} /></Button></TooltipTrigger><TooltipContent>Refresh pools</TooltipContent></Tooltip></div>
    <RecordFeed label="Asset liquidity pools" count={rows.length} loading={pools.loading} busy={pools.loading || pools.loadingMore} loadingLabel="Loading asset pool markets"
      notice={<RecordStatus label="pool markets" error={pools.error} retry={pools.retry} stale={pools.stale} />}
      empty={pools.error ? undefined : <RecordEmpty title={query ? "No matching loaded pools" : "No pools returned"} description="Coverage is limited to the records returned by Orion for this asset." filtered={!!query} />}
      summary={pools.data && `${number(loaded.length)} pools loaded · exact reserves as reported by Orion`}
      more={pools.data && <RecordContinuation read={pools} count={rows.length} label="pool markets" auto={false} />}>
      <Table aria-label="Asset pool pairs" className="table-fixed"><TableHeader><TableRow>
        <TableHead className="pl-3">Pool market</TableHead><TableHead className="hidden text-right md:table-cell">Reserves</TableHead><TableHead className="hidden w-24 text-right sm:table-cell">Fee</TableHead><TableHead className="w-24 text-right"><span className="sr-only">Pool page</span></TableHead>
      </TableRow></TableHeader><TableBody>{rows.map(pool => <TableRow key={pool.id} data-slot="asset-pool-market-row" className="[&>td]:py-2">
        <TableCell className="whitespace-normal pl-3"><PoolPairIdentity pool={pool} /></TableCell>
        <TableCell className="hidden whitespace-normal break-all text-right font-mono text-xs leading-4 tabular-nums md:table-cell">{pool.reserves.map(reserve => <div key={reserve.asset}>{formatMarketDecimal(reserve.amount)} <span className="text-muted-foreground">{assetCode(reserve.asset)}</span></div>)}</TableCell>
        <TableCell className="hidden text-right text-xs tabular-nums sm:table-cell">{(pool.fee_bp / 100).toFixed(2)}%</TableCell>
        <TableCell className="whitespace-normal text-right"><Button variant="ghost" size="xs" className="font-mono" asChild><Link href={`/liquidity-pools/${pool.id}`} prefetch={false} title={pool.id} aria-label={`View pool ${pool.id}`}>{shorten(pool.id, 3)}<ArrowRight16Regular aria-hidden="true" data-icon="inline-end" /></Link></Button></TableCell>
      </TableRow>)}</TableBody></Table>
    </RecordFeed>
  </section>;
}
