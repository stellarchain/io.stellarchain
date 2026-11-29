"use client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useMarketDepth } from "@/hooks/use-market-depth";
import { useSeen } from "@/hooks/use-seen";
import { assetCode } from "@/lib/explorer-discovery";
import { compact } from "@/lib/stellar-model";
import type { AssetMarket } from "@/lib/asset-markets";
import { marketLabel } from "@/lib/market-identity";
import { marketUtc } from "@/lib/market-detail";
import { cn } from "@/lib/utils";

/**
 * How far below the viewport a market row starts its own reads (depth, 7-day
 * line). Wide enough that a row has its figures before it scrolls into view;
 * the reads still pass through the page's bounded queue, three at a time.
 */
export const ROW_LOOK_AHEAD = "700px";

export const depthAmount = (value: number, complete: boolean) => `${complete ? "" : "≥"}${compact(value)}`;
const amount = depthAmount;

/** Bid/ask balance: bids fill from the left in green, asks from the right in red, by share. Decorative; callers write the values. */
export function DepthBar({ bid, ask, className }: { bid: number; ask: number; className?: string }) {
  const share = bid + ask > 0 ? (bid / (bid + ask)) * 100 : 50;
  return <span aria-hidden="true" className={cn("flex h-1 w-full gap-px overflow-hidden rounded-full bg-fill-secondary", className)}>
    <span className="h-full rounded-l-full bg-ios-green" style={{ width: `${share}%` }} />
    <span className="h-full flex-1 rounded-r-full bg-ios-red" />
  </span>;
}

/**
 * ±2% order-book depth, measured automatically once the cell is on screen.
 * Bids (−2%) fill the bar from the left in green, asks (+2%) from the right in
 * red, each sized by its share; both are notional in the pair's quote asset,
 * the unit its price column already shows, so the unit is spoken, not drawn.
 */
export function MarketDepthCell({ row }: { row: AssetMarket }) {
  const [cell, seen] = useSeen<HTMLSpanElement>(ROW_LOOK_AHEAD);
  const book = useMarketDepth(row, seen);
  const pair = marketLabel({ base: row.base_asset, counter: row.counter_asset });
  const unit = assetCode(row.counter_asset);
  const depth = book.depth;
  return <span ref={cell} className="ml-auto flex min-h-6 w-24 items-center justify-end">
    {!book.supported ? <span title="Depth is unavailable for this venue." className="text-xs text-muted-foreground">—</span>
      : book.error ? <Button variant="ghost" size="xs" className="text-muted-foreground" title={book.error} onClick={book.retry}>Try again<span className="sr-only"> loading depth for {pair}</span></Button>
      // The loaded cell's own boxes, empty: the figures fill in, nothing is swapped or moved.
      : book.loading ? <span role="status" aria-label={`Loading depth for ${pair}`} className="flex w-full flex-col gap-1">
        <span className="h-1 w-full rounded-full bg-fill-secondary" />
        <span className="flex w-full justify-between"><Skeleton className="h-2.5 w-7 rounded-[3px]" /><Skeleton className="h-2.5 w-7 rounded-[3px]" /></span>
      </span>
      : !depth ? <span title="Two valid sides of the order book are needed to calculate depth." className="text-xs text-muted-foreground">—</span>
      : <Tooltip><TooltipTrigger asChild>
        {/* The visible values lead the accessible name (WCAG 2.5.3); context follows. */}
        <button type="button" className="flex w-full flex-col gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <DepthBar bid={depth.bid} ask={depth.ask} />
          <span className="flex w-full items-baseline justify-between gap-2 text-[0.625rem] leading-none tabular-nums">
            <span className="text-success">{amount(depth.bid, depth.bidComplete)}<span className="sr-only">{" bids, "}</span></span>
            <span className="text-destructive">{amount(depth.ask, depth.askComplete)}<span className="sr-only">{` asks · ${pair} depth in ${unit}, within 2% of the midpoint`}</span></span>
          </span>
        </button>
      </TooltipTrigger><TooltipContent className="max-w-80 leading-relaxed">
        Bids (−2%) {amount(depth.bid, depth.bidComplete)} {unit} · asks (+2%) {amount(depth.ask, depth.askComplete)} {unit}. Notional within 2% of the best bid/ask midpoint, from up to 200 levels per side; ≥ marks a lower bound where that limit cuts through the band. Rounded visual estimate fetched {book.fetched ? marketUtc(book.fetched) : "just now"}. This is not an executable quote.
      </TooltipContent></Tooltip>}
  </span>;
}
