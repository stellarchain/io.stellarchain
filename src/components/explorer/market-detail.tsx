"use client";

import { useCallback, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { History16Regular } from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useMarketHistory } from "@/hooks/use-market-history";
import { useStableLiveCollection } from "@/hooks/use-stable-live-collection";
import { assetCode } from "@/lib/explorer-discovery";
import { number } from "@/lib/stellar-model";
import type { AssetMarket, AssetMarketPage } from "@/lib/asset-markets";
import { isClassicMarket, marketHref, marketLabel, type MarketIdentity } from "@/lib/market-identity";
import { marketObservationPath, parseMarketObservation, marketOrderBookPath, parseMarketOrderBook, marketTradesPath, parseMarketTrades,
  marketDisplayChange, marketDisplayDecimal, marketHistoryRange, marketDepth, marketBookSide, marketBookAmount, marketFigureSource, marketOtherVenues, marketQuoteUsd, marketUsdDisplay, marketUtc, marketVenue, type MarketBookRow } from "@/lib/market-detail";
import { staleReferenceNote } from "@/lib/cex-reference";
import { BoardCell, ExactText, sumBins } from "@/widgets/stellar/_markets-parts";
import { ChangePill, Placeholder } from "@/widgets/stellar/_parts";
import { MarketBookDepthWidget } from "@/widgets/stellar/market-book-depth";
import { MarketLiquidityWidget } from "@/widgets/stellar/market-liquidity";
import { MarketRangeWidget } from "@/widgets/stellar/market-range";
import { MarketTradesWidget } from "@/widgets/stellar/market-trades";
import { MarketVolumeWidget } from "@/widgets/stellar/market-volume";
import { MarketVwapWidget } from "@/widgets/stellar/market-vwap";
import { cn } from "@/lib/utils";
import { PairIcons, MarketAssetLink } from "./market-ui";
import { RecordEmpty, RecordStatus } from "./record-feed";
import { MarketRelated } from "./market-related";
import { useAccountQuery } from "./account-query";
import { MarketPanel, MarketPanelHeader } from "./market-panel";
import { MarketOrderBookFill } from "./market-order-book-fill";
import { MarketSourceDetails } from "./market-source-details";
import { MarketTradesTable } from "./market-trades-table";

const MarketHistoryChart = dynamic(() => import("./market-history-chart").then(module => module.MarketHistoryChart), { loading: () => <MarketPanel role="region" aria-label="Market price history"><MarketPanelHeader><CardTitle><h2>Price</h2></CardTitle></MarketPanelHeader><Skeleton className="m-4 min-h-80 flex-1 sm:min-h-[420px]" /></MarketPanel> });

const PANELS = [["chart", "Chart"], ["book", "Order book"], ["trades", "Trades"], ["markets", "Markets"]] as const;
// Use the same lg breakpoint as the responsive panel classes.
const WIDE_TERMINAL = "(min-width: 64rem)";
const wideTerminalSnapshot = () => window.matchMedia(WIDE_TERMINAL).matches;
const subscribeWideTerminal = (change: () => void) => {
  const query = window.matchMedia(WIDE_TERMINAL);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};
/**
 * The candles and the order book always share a row and a height once both show
 * (from lg): side by side on two columns, three to one on four, four to two on
 * six. Below lg one panel shows at a time and takes the row.
 */
const CHART_SPAN = "col-span-2 row-span-3 lg:col-span-1 @min-[832px]:col-span-3 @min-[1256px]:col-span-4";
const BOOK_SPAN = "col-span-2 row-span-3 lg:col-span-1 @min-[832px]:col-span-1 @min-[1256px]:col-span-2";
/** Levels shown per side; the book is read deeper so ±2% depth comes from the same snapshot. */
const BOOK_ROWS = 6, BOOK_LIMIT = 50, DAY = 86400000;
const RECENT_TRADE_LIMIT = 20;

export function MarketDetailPage({ identity }: { identity: MarketIdentity }) {
  const { params, change } = useAccountQuery();
  const panel = PANELS.find(([value]) => value === params.get("market_panel"))?.[0] ?? "chart";
  const wide = useSyncExternalStore(subscribeWideTerminal, wideTerminalSnapshot, () => false);
  const range = marketHistoryRange(params.get("market_range"));
  const [details, setDetails] = useState(false);
  const path = marketObservationPath(identity);
  const load = useCallback(async () => parseMarketObservation(await cachedRead<unknown>(path, true), identity), [identity, path]);
  const observation = useExplorerQuery(path, load, { refreshInterval: 10000 });
  const classic = isClassicMarket(identity);
  const history = useMarketHistory(identity, range, classic, range === "custom" ? { from: params.get("market_from") ?? "", through: params.get("market_to") ?? "" } : undefined);
  const observations = observation.data?._embedded.records ?? [];
  const { row, others } = marketFigureSource(observations);
  const base = assetCode(identity.base), quote = assetCode(identity.counter), loading = observation.loading;
  // The chart period's buckets feed the strips under the 24h figures: the same read, summed into a few bars.
  const strips = useMemo(() => {
    const data = history.data;
    if (!data?.records.length) return null;
    const byTime = new Map(data.records.map(record => [Number(record.timestamp), record]));
    const pick = (key: "base_volume" | "counter_volume" | "trade_count") => sumBins(data.points.map(point => { const record = byTime.get(point.time); return record ? Number(record[key]) : null; }));
    const days = Math.max(1, Math.round((data.to - data.from) / DAY));
    return { base: pick("base_volume"), quote: pick("counter_volume"), trades: pick("trade_count"), period: `${number(days)} ${days === 1 ? "day" : "days"} of the chart` };
  }, [history.data]);
  const inspect = () => { setDetails(true); requestAnimationFrame(() => { const target = document.getElementById("market-observations"); target?.scrollIntoView({ block: "start" }); target?.focus({ preventScroll: true }); }); };
  // Below lg one panel shows at a time; from lg the board and the sheets show them all.
  const cell = (name: string) => cn("min-w-0 flex-col", panel === name ? "flex" : "hidden lg:flex");
  return <div className="explorer-page">
    <div role="region" aria-label="Market terminal" className="flex min-w-0 flex-col gap-(--explorer-page-gap)">
      <section role="region" aria-label="Market snapshot" className="flex min-w-0 flex-col gap-(--explorer-page-gap)">
        <MarketIdentityHeader identity={identity} row={row} page={observation.data} others={others} loading={loading} empty={!loading && !observation.error && !row}>
          <ToggleGroup type="single" variant="outline" size="sm" aria-label="Market terminal panel" className="grid w-full grid-cols-4 lg:hidden" value={panel} onValueChange={value => value && change({ market_panel: value === "chart" ? null : value })}>
            {PANELS.map(([value, label]) => <ToggleGroupItem key={value} value={value} aria-label={label} className="min-w-0 px-2">{value === "book" ? "Book" : label}</ToggleGroupItem>)}
          </ToggleGroup>
        </MarketIdentityHeader>
        <RecordStatus label="market activity" error={observation.error} retry={observation.retry} stale={observation.stale} />
        {/* The board: the candles lead, the order book sits over its depth, and the 24h figures follow. */}
        <div className={cn("shelf-grid", panel !== "chart" && panel !== "book" && "max-lg:hidden")}>
          <div className="bento">
            <BoardCell index={0} className={cn(cell("chart"), CHART_SPAN)}>{classic ? <MarketHistoryChart identity={identity} history={history} range={range} onInspect={inspect} /> : <UnavailablePanel title="Price" label="Market price history" description="Daily prices are unavailable for this token pair." />}</BoardCell>
            <BoardCell index={1} className={cn(cell("book"), BOOK_SPAN)}>{classic ? <MarketBook identity={identity} enabled={wide || panel === "book"} /> : <UnavailablePanel title="Order book" label="Market order book" description="No classic order book is available for this token pair." />}</BoardCell>
            <MarketRangeWidget index={2} row={row} base={base} quote={quote} loading={loading} />
            <MarketVolumeWidget index={3} side="base" code={base} value={row?.base_volume_24h} series={strips?.base ?? null} period={strips?.period ?? null} loading={loading} />
            <MarketVolumeWidget index={4} side="quote" code={quote} value={row?.counter_volume_24h} series={strips?.quote ?? null} period={strips?.period ?? null} loading={loading} />
            <MarketTradesWidget index={5} trades={row?.trades_24h} series={strips?.trades ?? null} period={strips?.period ?? null} loading={loading} />
            <MarketVwapWidget index={6} vwap={row?.vwap_24h} price={row?.price} quote={quote} loading={loading} />
            {classic && <MarketLiquidityWidget identity={identity} active={wide || panel === "chart" || panel === "book"} index={7} />}
          </div>
        </div>
      </section>
      <div className="grid min-w-0 gap-(--explorer-page-gap) lg:grid-cols-2">
        <div className={cell("trades")}>{classic ? <MarketTrades identity={identity} enabled={wide || panel === "trades"} /> : <UnavailablePanel title="Recent trades" label="Market recent trades" description="Trade history is unavailable for this token pair." />}</div>
        <div className={cell("markets")}><MarketRelated identity={identity} enabled={wide || panel === "markets"} /></div>
      </div>
    </div>
    <MarketSourceDetails historyKey={`${range}:${params.get("market_from")}:${params.get("market_to")}`} identity={identity} row={row} others={others} coverage={observation.data?.coverage} history={history.data} open={details} onOpenChange={setDetails} />
  </div>;
}

/** The pair's identity with the last price as the page's headline: exact, with its 24h change and a USD reference where the quote is XLM. */
function MarketIdentityHeader({ identity, row, page, others, loading, empty, children }: { identity: MarketIdentity; row?: AssetMarket; page?: AssetMarketPage; /** Venues that report the pair but are not in `row`'s figures. */ others: string[]; loading: boolean; empty: boolean; children: ReactNode }) {
  const base = assetCode(identity.base), quote = assetCode(identity.counter);
  const cex = useCexLatest(identity.counter === "native"), xlm = cex.data?.quote.usd;
  const usd = marketQuoteUsd(row?.price ?? null, identity.counter, xlm?.price);
  const moved = row?.price_change_24h_pct ?? null;
  const staleReference = staleReferenceNote(xlm, cex.quoteStale), elsewhere = marketOtherVenues(others);
  return <header data-slot="entity-hero" className="flex min-w-0 flex-col gap-4 pt-2 md:pt-4 lg:flex-row lg:items-end lg:justify-between">
    <div className="flex min-w-0 items-center gap-3.5">
      <PairIcons base={identity.base} counter={identity.counter} large />
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="min-w-0 text-[1.5rem] leading-tight font-semibold tracking-tight break-words text-heading sm:text-[1.75rem]">{marketLabel(identity)}</h1>
        <span className="flex min-w-0 items-center gap-1.5"><MarketAssetLink asset={identity.base} /><span className="text-xs text-tertiary">/</span><MarketAssetLink asset={identity.counter} /></span>
      </div>
    </div>
    {/* The pair sets the compact panel position before the live facts can wrap. */}
    {children}
    <div className="flex min-w-0 flex-col gap-1.5 lg:items-end">
      {loading ? <Placeholder className="h-[34px] w-56" /> : <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1.5 lg:justify-end">
        <ExactText text={marketDisplayDecimal(row?.price ?? null)} title={row?.price ? `${row.price} ${quote} per ${base}` : "No last price reported"} className="text-[2.125rem] leading-none font-semibold tracking-tight break-all text-heading tabular" />
        <span className="text-sm font-medium text-tertiary">{quote}</span>
        <ChangePill value={moved} text={`${marketDisplayChange(moved)} · 24h`} animate="settle" unavailable="No 24h change reported" className="h-6 self-center px-2 text-xs" />
      </div>}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 lg:justify-end">
        {/* The badge names the venue the figures come from; any other venue is named apart from it. */}
        {row && <Badge variant="secondary">{marketVenue(row.venue)}</Badge>}
        <p className="flex flex-wrap gap-x-1.5 text-xs text-tertiary tabular lg:justify-end">
          {usd !== null && xlm && <span title={`${row!.price} XLM × Orion CEX XLM/USD ${xlm.price} · ${marketUtc(xlm.last_updated_at)}${cex.quoteStale ? " · stale" : ""}`}>≈ {marketUsdDisplay(usd)} ·{staleReference ? ` ${staleReference} ·` : ""}</span>}
          <span>{row?.observed_at ? `Observed ${marketUtc(row.observed_at)}` : "Last price · 24h change"}</span>
          {elsewhere && <span>· {elsewhere}</span>}
        </p>
      </div>
      {(page?.coverage?.complete === false || empty) && <p className="text-xs text-tertiary">{empty ? "No recent market activity reported." : "Market activity coverage is incomplete."}</p>}
    </div>
  </header>;
}

function UnavailablePanel({ title, label, description }: { title: string; label: string; description: string }) {
  return <MarketPanel role="region" aria-label={label}><MarketPanelHeader><CardTitle><h2>{title}</h2></CardTitle></MarketPanelHeader><RecordEmpty title={`${title} unavailable`} description={description} /></MarketPanel>;
}

/** The order book over its ±2% depth: one region, two surfaces, one read of the book. */
function MarketBook({ identity, enabled }: { identity: MarketIdentity; enabled: boolean }) {
  const path = marketOrderBookPath(identity, BOOK_LIMIT), load = useCallback(() => cachedRead(path, true, (value, startedAt) => ({
    levels: parseMarketOrderBook(value, identity, BOOK_LIMIT), startedAt,
  })), [path, identity]);
  const book = useExplorerQuery(enabled ? path : null, load, { refreshInterval: 10000 });
  const { rows: snapshots, hold, resume, viewportRef, pending } = useStableLiveCollection(path, book.data ? [book.data] : [], JSON.stringify(book.data?.levels));
  const reading = snapshots[0], snapshot = reading?.levels, base = assetCode(identity.base), quote = assetCode(identity.counter);
  const loading = book.loading || (!enabled && !snapshot);
  const asks = snapshot ? marketBookSide(snapshot.asks, "asks", BOOK_ROWS) : [], bids = snapshot ? marketBookSide(snapshot.bids, "bids", BOOK_ROWS) : [];
  // One scale for both sides, so a bar compares depth across the spread.
  const scale = Math.max(asks.at(-1)?.cumulative ?? 0, bids.at(-1)?.cumulative ?? 0);
  const bid = bids[0]?.price, ask = asks[0]?.price, spread = bid !== undefined && ask !== undefined && bid > 0 && ask >= bid ? ask - bid : null;
  const depth = snapshot ? marketDepth(snapshot, BOOK_LIMIT) : null;
  const side = (name: "bids" | "asks", rows: MarketBookRow[]) => <section aria-label={name === "bids" ? "Bid levels" : "Ask levels"} className={cn("flex min-h-0 min-w-0 flex-1 flex-col", name === "asks" && "justify-end")}>
    <h3 className="sr-only">{name === "bids" ? "Bids" : "Asks"}</h3>
    {!rows.length && <RecordEmpty title={name === "bids" ? "No bids returned" : "No asks returned"} description={`The order book has no ${name === "bids" ? "bid" : "ask"} levels.`} className="min-h-24 px-4 py-4" />}
    {(name === "asks" ? [...rows].reverse() : rows).map(row => <BookLevel key={row.level.price} row={row} side={name} scale={scale} base={base} quote={quote} />)}
  </section>;
  return <section role="region" aria-label="Market order book" className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
    <MarketPanel className="min-h-0">
      <MarketPanelHeader className="gap-x-2"><CardTitle><h2>Order book</h2></CardTitle>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <MarketOrderBookFill reading={reading} identity={identity} limit={BOOK_LIMIT} stale={book.stale} held={pending} />
          {/* Keep the action's space so a pending update cannot move the held levels. */}
          <Button type="button" variant="ghost" size="sm" aria-label="Show latest order book" onClick={resume} disabled={!pending} className={cn("px-2", !pending && "invisible")}>Latest</Button>
        </div>
      </MarketPanelHeader>
      <CardContent ref={viewportRef} tabIndex={0} aria-label="Order book levels" onFocusCapture={hold} onPointerDownCapture={hold} className="flex min-h-0 min-w-0 flex-1 flex-col px-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {book.error && <div className="px-4 pt-3"><RecordStatus label="order book" error={book.error} retry={book.retry} stale={book.stale} /></div>}
        {loading ? <Skeleton className="m-4 flex-1" /> : book.error && !book.data ? null : <>
          <div aria-hidden="true" className="grid grid-cols-[1.15fr_1fr_1fr] gap-2 px-4 pt-2 pb-1.5 text-[0.6875rem] text-tertiary"><span>Price · {quote}</span><span className="text-right">Amount · {base}</span><span className="text-right">Total · {quote}</span></div>
          {side("asks", asks)}
          <div className="flex items-baseline justify-between gap-3 border-y-[0.5px] border-split bg-fill-quaternary px-4 py-1.5 text-[0.6875rem] text-tertiary tabular">
            <span className="flex min-w-0 items-baseline gap-1.5"><span>Mid</span><span title={spread === null ? undefined : `Midpoint of best bid ${bids[0].level.price} and best ask ${asks[0].level.price}`} className="truncate font-mono text-[0.8125rem] font-semibold text-heading">{spread === null ? "—" : ((bid! + ask!) / 2).toFixed(7)}</span></span>
            <span className="flex shrink-0 items-baseline gap-1.5"><span>Spread</span><span className="font-mono text-xs text-heading">{spread === null ? "—" : `${(spread / ask! * 100).toFixed(3)}%`}</span></span>
          </div>
          {side("bids", bids)}
        </>}
      </CardContent>
    </MarketPanel>
    <MarketBookDepthWidget index={1} depth={depth} quote={quote} loading={loading} unavailable={book.error && !book.data ? "The order book could not be read" : undefined} limit={BOOK_LIMIT} className="h-[180px] shrink-0" />
  </section>;
}

/** One level: price, base amount and quote total, over a bar of cumulative depth from the spread. */
function BookLevel({ row, side, scale, base, quote }: { row: MarketBookRow; side: "bids" | "asks"; scale: number; base: string; quote: string }) {
  const descriptionId = useId(), bid = side === "bids";
  const description = `${bid ? "Bid" : "Ask"} price ${row.level.price}. Exact ratio ${row.level.price_r.n}/${row.level.price_r.d}. Amount ${row.level.amount} ${bid ? quote : base}.`;
  return <Tooltip><TooltipTrigger asChild><button type="button" aria-describedby={descriptionId} className="relative grid min-h-6 w-full min-w-0 grid-cols-[1.15fr_1fr_1fr] items-center gap-2 px-4 text-left font-mono text-[0.6875rem] tabular-nums outline-none hover:bg-fill-tertiary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
    <span aria-hidden="true" className={cn("absolute inset-y-px right-0 rounded-l-[3px]", bid ? "bg-ios-green/14" : "bg-ios-red/14")} style={{ width: `${scale > 0 ? row.cumulative / scale * 100 : 0}%` }} />
    <span className={cn("relative", bid ? "text-ios-green" : "text-ios-red [.dark_&]:text-[#ff6961]")}>{marketDisplayDecimal(row.level.price, 12)}</span>{" "}
    <span className="relative text-right">{marketBookAmount(row.base)}</span>{" "}
    <span className="relative text-right text-secondary">{marketBookAmount(row.quote)}</span>
  </button></TooltipTrigger><span id={descriptionId} className="sr-only">{description}</span><TooltipContent className="max-w-80 break-all">{description}</TooltipContent></Tooltip>;
}

function MarketTrades({ identity, enabled }: { identity: MarketIdentity; enabled: boolean }) {
  const path = marketTradesPath(identity, { type: "all", limit: RECENT_TRADE_LIMIT });
  const load = useCallback(() => cachedRead(path, true, value => parseMarketTrades(value, identity, path)), [identity, path]);
  const trades = useExplorerQuery(enabled ? path : null, load, { refreshInterval: 10000 });
  const { incoming, fingerprint } = useMemo(() => {
    const incoming = trades.data?._embedded.records.slice(0, RECENT_TRADE_LIMIT) ?? [];
    const fingerprint = JSON.stringify(incoming.map(trade => [
      trade.id, trade.operation_id, trade.ledger_close_time,
      trade.price.n, trade.price.d, trade.base_amount, trade.counter_amount,
      trade.trade_type, trade.trade_type === "liquidity_pool" ? trade.pool_id : null,
    ]));
    return { incoming, fingerprint };
  }, [trades.data]);
  const { rows, hold, resume, viewportRef, pending } = useStableLiveCollection(path, incoming, fingerprint);
  const loading = trades.loading || (!enabled && !rows.length);
  const href = marketHref(identity.base, identity.counter, "trades");
  return <MarketPanel role="region" aria-label="Market recent trades">
    <MarketPanelHeader><CardTitle><h2>Recent trades</h2></CardTitle><div className="flex items-center gap-2">{pending && <Button variant="ghost" size="sm" aria-label="Show latest trades" onClick={resume}>Latest</Button>}<Button variant="outline" size="sm" asChild><Link href={href} aria-label="Trade history" prefetch={false}><History16Regular data-icon="inline-start" />History</Link></Button></div></MarketPanelHeader>
    {trades.error && <div className="px-4 pt-3"><RecordStatus label="trades" error={trades.error} retry={trades.retry} stale={trades.stale} /></div>}
    {loading ? <Skeleton className="m-4 h-96" /> : !rows.length && !trades.error ? <RecordEmpty title="No trades returned" description="No classic on-chain executions were returned for this pair." className="min-h-32 px-4 py-6" />
      : <div ref={viewportRef} tabIndex={0} aria-label="Recent trades list" onFocusCapture={hold} onPointerDownCapture={hold} className="min-w-0 rounded-b-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"><MarketTradesTable rows={rows} identity={identity} compact tooltipsEnabled={enabled} /></div>}
  </MarketPanel>;
}
