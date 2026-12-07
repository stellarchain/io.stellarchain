"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { ArrowRight16Regular } from "@fluentui/react-icons";
import { CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHeader, TableHead, TableRow, TableCell, TableBody } from "@/components/ui/table";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useStableLiveCollection } from "@/hooks/use-stable-live-collection";
import { assetCode } from "@/lib/explorer-discovery";
import { assetMarketsPath, parseAssetMarkets } from "@/lib/asset-markets";
import { marketHref, type MarketIdentity } from "@/lib/market-identity";
import { marketDisplayDecimal } from "@/lib/market-detail";
import { cn } from "@/lib/utils";
import { RecordStatus, RecordEmpty } from "./record-feed";
import { MarketChange } from "./market-ui";
import { useAccountQuery } from "./account-query";
import { MarketPanel, MarketPanelHeader } from "./market-panel";
import { ListSearch } from "./list-toolbar";

const RELATED_MARKET_LIMIT = 50;

/**
 * Other markets of the base asset. From lg the list fills whatever height its
 * row leaves and scrolls inside it; below lg it flows with the page.
 */
export function MarketRelated({ identity, enabled }: { identity: MarketIdentity; enabled: boolean }) {
  const { params, change } = useAccountQuery(), text = params.get("market_pair_q") ?? "", query = text.trim().toLowerCase();
  const path = assetMarketsPath(identity.base, RELATED_MARKET_LIMIT);
  const load = useCallback(async () => parseAssetMarkets(await cachedRead<unknown>(path, true), identity.base, path), [identity.base, path]);
  const markets = useExplorerQuery(enabled ? path : null, load, { refreshInterval: 10000 });
  const { incoming, fingerprint } = useMemo(() => {
    const incoming = markets.data?._embedded.records.slice(0, RELATED_MARKET_LIMIT) ?? [];
    const fingerprint = JSON.stringify(incoming.map(row => [row.id, row.base_asset, row.counter_asset, row.price, row.price_change_24h_pct]));
    return { incoming, fingerprint };
  }, [markets.data]);
  const { rows: stableRows, hold, resume, viewportRef, pending } = useStableLiveCollection(path, incoming, fingerprint);
  const loading = markets.loading || (!enabled && !stableRows.length);
  const rows = stableRows.filter(row => (row.base_asset + row.counter_asset).toLowerCase().includes(query));
  const base = assetCode(identity.base);
  return <MarketPanel role="region" aria-label="Related Stellar markets">
    <MarketPanelHeader>
      <CardTitle><h2>{base} markets</h2></CardTitle>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {pending && <Button variant="ghost" size="sm" aria-label="Show latest markets" onClick={resume}>Latest</Button>}
        <ListSearch label="Filter markets" value={text} onChange={value => change({ market_pair_q: value || null })} placeholder="Filter pairs" className="min-w-0 flex-1 sm:w-44 sm:flex-none" />
      </div>
    </MarketPanelHeader>
    {markets.error && <div className="px-4 pt-3"><RecordStatus label="markets" error={markets.error} stale={markets.stale} retry={markets.retry} /></div>}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:relative lg:min-h-60" onFocusCapture={hold} onPointerDownCapture={hold}>
      <div ref={viewportRef} tabIndex={0} aria-label="Markets list" onScroll={event => event.currentTarget.scrollTop > 0 && hold()} className="min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:absolute lg:inset-0 lg:overflow-y-auto lg:overscroll-contain">
        {loading ? <Skeleton role="status" aria-label="Loading markets" className="m-4 h-48" /> : !rows.length && !markets.error ? <RecordEmpty title={query ? "No matching markets" : "No markets returned"} description={query ? "Try another symbol or issuer." : "No pair observations are available for this asset."} className="min-h-32 px-4 py-6" />
          : <Table className="table-fixed text-xs" aria-label="Related markets"><TableHeader className="sticky top-0 z-10 bg-card"><TableRow><TableHead className="w-[38%] pl-4">Pair</TableHead><TableHead className="px-2 text-right">Price</TableHead><TableHead className="w-24 pr-4 text-right">24h change</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map(row => {
              const current = row.base_asset === identity.base && row.counter_asset === identity.counter;
              return <TableRow key={row.id} className={cn(current && "bg-muted/60")}>
                <TableCell className="py-0.5 pl-4"><Link href={marketHref(row.base_asset, row.counter_asset)} prefetch={false} title={`${row.base_asset} / ${row.counter_asset}`} aria-description={`${row.base_asset} / ${row.counter_asset}. Switch to this market.`} aria-current={current ? "page" : undefined} className="flex min-h-7 min-w-0 items-center rounded-sm font-medium outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"><span className="truncate">{assetCode(row.base_asset)}<span className="font-normal text-muted-foreground">/{assetCode(row.counter_asset)}</span></span></Link></TableCell>
                <TableCell className="px-2 py-0.5 text-right font-mono tabular-nums" title={`${row.price ?? "Unavailable"} ${assetCode(row.counter_asset)} per ${assetCode(row.base_asset)}`}>{marketDisplayDecimal(row.price, 12)}</TableCell>
                <TableCell className="py-0.5 pr-4 text-right"><MarketChange value={row.price_change_24h_pct} /></TableCell>
              </TableRow>;
            })}</TableBody></Table>}
      </div>
    </div>
    <div className="border-t px-4 py-2"><Button variant="subtle-link" size="xs" className="px-0" asChild><Link href={"/assets/" + encodeURIComponent(identity.base === "native" ? "XLM" : identity.base) + "/pairs"} prefetch={false}>All {base} markets<ArrowRight16Regular data-icon="inline-end" /></Link></Button></div>
  </MarketPanel>;
}
