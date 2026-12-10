"use client";

import { useCallback, useMemo } from "react";
import { DataBarVertical20Filled, Money20Filled, Pulse20Filled, ArrowsBidirectional20Filled } from "@fluentui/react-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { reportsPartialArchiveCoverage } from "@/lib/archive-coverage";
import { assetCode } from "@/lib/explorer-discovery";
import { marketLabel, type MarketIdentity } from "@/lib/market-identity";
import { number } from "@/lib/stellar-model";
import { marketDisplayDecimal, marketRatioPrice, marketTradesPath, parseMarketTrades, type MarketTradePage, type MarketTradeVenue } from "@/lib/market-detail";
import { BarStrip, Figure, ScaleTrack, sumBins } from "@/widgets/stellar/_markets-parts";
import { FactWidget } from "@/widgets/stellar/fact";
import { MarketTapePriceWidget } from "@/widgets/stellar/market-tape-price";
import { MarketTapeSizesWidget } from "@/widgets/stellar/market-tape-sizes";
import { MarketTapeVenuesWidget } from "@/widgets/stellar/market-tape-venues";
import { RecordFeed, RecordStatus, RecordEmpty } from "./record-feed";
import { PageHeading } from "./discovery-ui";
import { RecordContinuation } from "./infinite-scroll";
import { MarketTradesTable } from "./market-trades-table";
import { useAccountQuery } from "./account-query";
import { ListSearch, ListToolbar, SortSelect, ViewMenu } from "./list-toolbar";
import { SectionTabs } from "./section-tabs";

const VENUES = [
  { value: "all", label: "All venues" },
  { value: "orderbook", label: "Order book" },
  { value: "liquidity_pool", label: "Liquidity pools" },
] as const;
const ORDERS = [["desc", "Newest first"], ["asc", "Oldest available"]] as const;

export function MarketTradeHistory({ identity }: { identity: MarketIdentity }) {
  const { params, change } = useAccountQuery(), { base, counter } = identity;
  const type = (VENUES.some(venue => venue.value === params.get("trade_type")) ? params.get("trade_type") : "all") as MarketTradeVenue;
  const order = params.get("trade_order") === "asc" ? "asc" : "desc";
  const query = params.get("trade_q") ?? "";
  const read = useCallback((path: string, fresh = false) =>
    cachedRead(path, fresh, value => parseMarketTrades(value, { base, counter }, path)), [base, counter]);
  const trades = useInfiniteExplorerRead<MarketTradePage>(marketTradesPath(identity, { type, order, limit: 50 }), { read, live: false });
  const archivePath = marketTradesPath(identity, { type, order: "asc", limit: 1 });
  const loadArchive = useCallback(() => read(archivePath), [read, archivePath]);
  const archive = useExplorerQuery(trades.data ? archivePath : null, loadArchive, { refreshInterval: 0 });
  const coverages = [trades.data, ...(trades.continuationPages ?? []), archive.data]
    .filter(page => page !== undefined)
    .map(page => page.coverage);
  const partial = coverages.some(reportsPartialArchiveCoverage);
  const complete = coverages.every(coverage => coverage?.complete === true);
  const loaded = trades.data?._embedded.records ?? [], needle = query.trim().toLowerCase();
  const rows = loaded.filter(row => [row.operation_id, row.ledger_close_time, row.base_amount, row.counter_amount, row.pool_id ?? ""].some(value => value.toLowerCase().includes(needle)));
  const pair = marketLabel(identity);
  const setVenue = (value: string) => change({ trade_type: value === "all" ? null : value });
  // The board reads the loaded trades and nothing else: the same rows as the table, before the text filter.
  const records = trades.data?._embedded.records;
  const tape = useMemo(() => {
    const ordered = order === "asc" ? records ?? [] : [...(records ?? [])].reverse();
    const prices = ordered.map(row => Number(row.price.n) / Number(row.price.d)).filter(value => Number.isFinite(value) && value > 0);
    const sizes = ordered.map(row => Number(row.base_amount)), totals = ordered.map(row => Number(row.counter_amount));
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
    const time = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
    // Trades per equal slice of the loaded span, so a burst reads as a tall bar.
    const times = ordered.map(row => Date.parse(row.ledger_close_time)), from = times[0], through = times.at(-1) ?? from;
    const pace = Array.from({ length: 20 }, () => 0);
    for (const at of times) pace[through > from ? Math.min(19, Math.floor((at - from) / (through - from) * 20)) : 19]++;
    const newest = ordered.at(-1), low = prices.length ? Math.min(...prices) : null, high = prices.length ? Math.max(...prices) : null;
    return {
      prices, sizes, totals, pace, newest, low, high, last: prices.at(-1) ?? null,
      base: sum(sizes), quote: sum(totals),
      pools: ordered.filter(row => row.trade_type === "liquidity_pool").length,
      span: ordered.length ? `${number(ordered.length)} loaded · ${time(ordered[0].ledger_close_time)} to ${time(newest!.ledger_close_time)} UTC` : null,
    };
  }, [records, order]);
  const baseCode = assetCode(base), quoteCode = assetCode(counter), busy = trades.loading, none = !loaded.length;
  const compactFormat = { notation: "compact", maximumFractionDigits: 2 } as const;
  return <div className="explorer-page">
    <PageHeading title={`${pair} trade history`} description="Classic on-chain executions · UTC" />
    <div role="region" aria-label="Loaded trades at a glance" className="shelf-grid">
      <div className="bento">
        <MarketTapePriceWidget index={0} identity={identity} price={tape.newest ? marketDisplayDecimal(marketRatioPrice(tape.newest.price)) : null} prices={tape.prices} span={tape.span} loading={busy} />
        <MarketTapeVenuesWidget index={1} book={loaded.length - tape.pools} pools={tape.pools} loading={busy} />
        <MarketTapeSizesWidget index={2} base={baseCode} sizes={tape.sizes} loading={busy} />
        <FactWidget index={3} icon={<Pulse20Filled />} tint="var(--ios-orange)" title="Loaded trades" subtitle="In the table below" value={busy ? "…" : <Figure value={loaded.length} />} meta="Bars · equal slices of the loaded span">
          <BarStrip values={tape.pace} tint="var(--ios-orange)" index={3} className="h-10" />
        </FactWidget>
        <FactWidget index={4} icon={<DataBarVertical20Filled />} tint="var(--ios-blue)" title="Base volume" subtitle="Loaded trades" value={busy ? "…" : none ? "—" : <Figure value={tape.base} format={compactFormat} />} unit={baseCode} meta="Bars follow the order of execution">
          <BarStrip values={sumBins(tape.sizes)} tint="var(--ios-blue)" index={4} className="h-10" />
        </FactWidget>
        <FactWidget index={5} icon={<Money20Filled />} tint="var(--ios-indigo)" title="Quote volume" subtitle="Loaded trades" value={busy ? "…" : none ? "—" : <Figure value={tape.quote} format={compactFormat} />} unit={quoteCode} meta="Bars follow the order of execution">
          <BarStrip values={sumBins(tape.totals)} tint="var(--ios-indigo)" index={5} className="h-10" />
        </FactWidget>
        <FactWidget index={6} icon={<ArrowsBidirectional20Filled />} tint="var(--ios-teal)" title="Price range" subtitle="Low to high, loaded" value={busy ? "…" : tape.low === null || tape.high === null || tape.low <= 0 ? "—" : <Figure value={(tape.high - tape.low) / tape.low} format={{ style: "percent", maximumFractionDigits: 2 }} />} unit="wide"
          meta={tape.low === null || tape.high === null ? "No trades loaded" : `Newest sits ${tape.high > tape.low ? Math.round(((tape.last ?? tape.low) - tape.low) / (tape.high - tape.low) * 100) : 50}% up the range`}>
          <ScaleTrack value={tape.low === null || tape.high === null || tape.last === null ? null : tape.high > tape.low ? tape.last - tape.low : 0.5} max={tape.low !== null && tape.high !== null && tape.high > tape.low ? tape.high - tape.low : 1} tint="var(--ios-teal)" index={6} labels={["low", "high"]} />
        </FactWidget>
      </div>
    </div>
    <Tabs value={type} onValueChange={setVenue}>
      <SectionTabs label="Trade venues" value={type} onValueChange={setVenue}
        items={VENUES.map(venue => ({ ...venue, controls: "market-trade-results" }))}>
        <ListToolbar>
          <ListSearch label="Filter trades" placeholder="Amount, date or operation…" value={query} onChange={value => change({ trade_q: value || null })} />
          <ViewMenu saveTitle={`${pair} trades`} />
        </ListToolbar>
      </SectionTabs>
    </Tabs>
    {partial && <p role="note" className="text-[0.8125rem] text-secondary">Orion’s historical execution archive is incomplete. Some trades may be unavailable.</p>}
    {!!archive.data && !partial && !complete && <p role="note" className="text-[0.8125rem] text-secondary">Orion does not report complete historical execution coverage.</p>}
    {archive.error && !archive.rateLimited && (
      <Alert>
        <AlertTitle>Archive coverage unavailable</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{archive.stale && "Showing the last archive coverage loaded. "}{archive.error}</span>
          <Button variant="outline" size="sm" disabled={archive.refreshing} onClick={archive.retry}>Retry archive check</Button>
        </AlertDescription>
      </Alert>
    )}
    <div id="market-trade-results" role="tabpanel" aria-label="Trades for the selected venue" className="min-w-0">
      <RecordFeed label="Market trade history" count={rows.length} loading={trades.loading}
        controls={trades.data && <span className="tabular-nums">{query ? `${number(rows.length)} of ${number(loaded.length)}` : number(loaded.length)} trades loaded</span>}
        actions={<SortSelect label="Trade history order" value={order} onChange={value => change({ trade_order: value === "desc" ? null : value })} options={ORDERS} />}
        notice={<RecordStatus label="trade history" error={trades.error} retry={trades.retry} stale={trades.stale} />}
        empty={trades.error ? null : <RecordEmpty filtered={!!query} title={query ? "No matching trades" : "No trades returned"} description={query ? "Try another amount, date or operation." : "No classic on-chain executions were returned for this pair."} />}
        more={<RecordContinuation read={trades} count={loaded.length} auto={false} label="trades" />}>
        <MarketTradesTable rows={rows} identity={identity} />
      </RecordFeed>
    </div>
  </div>;
}
