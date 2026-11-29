"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { MarketIdentity } from "@/lib/market-identity";
import { formatMarketDecimal } from "@/lib/asset-markets";
import { assetCode } from "@/lib/explorer-discovery";
import { marketDisplayDecimal, marketRatioPrice, marketTradeTicks, marketUtc, type MarketTrade } from "@/lib/market-detail";
import { cn } from "@/lib/utils";

/**
 * A trade amount at the table's width. The short form writes a very small
 * amount as an exponent ("1e-7"); a reader wants the decimal, and it fits.
 */
const shown = (value: string) => {
  const short = marketDisplayDecimal(value, 12);
  return short.includes("e-") ? formatMarketDecimal(value) : short;
};

function Venue({ row, short = false }: { row: MarketTrade; short?: boolean }) {
  if (row.trade_type === "orderbook") return <>{short ? "Book" : "Order book"}</>;
  return row.pool_id ? <Link href={`/liquidity-pools/${row.pool_id}`} prefetch={false} title={row.pool_id} className="inline-flex min-h-6 items-center hover:underline">{short ? "Pool" : "Liquidity pool"}</Link> : <>{short ? "Pool" : "Liquidity pool"}</>;
}

function TradeAmount({ row, base, quote, compact, tooltipEnabled }: {
  row: MarketTrade;
  base: string;
  quote: string;
  compact: boolean;
  tooltipEnabled: boolean;
}) {
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef(false);
  if (!tooltipEnabled && open) setOpen(false);
  // CSS can reveal the wide panel before the terminal observes the breakpoint.
  useLayoutEffect(() => {
    if (!tooltipEnabled || !pendingFocus.current) return;
    pendingFocus.current = false;
    if (trigger.current?.matches(":focus")) setOpen(true);
  }, [tooltipEnabled]);
  const amount = compact ? shown(row.base_amount) : formatMarketDecimal(row.base_amount);
  const description = `${row.base_amount} ${base} · ${row.counter_amount} ${quote}. Price ratio ${row.price.n}/${row.price.d}.`;
  // Retire the portal with the panel so its anchor never resizes out from under it.
  return <Tooltip open={tooltipEnabled && open} onOpenChange={next => {
    if (tooltipEnabled) setOpen(next);
    else pendingFocus.current = next && trigger.current?.matches(":focus") === true;
  }}>
    <TooltipTrigger asChild onBlur={() => { pendingFocus.current = false; }}>
      <button ref={trigger} type="button" aria-describedby={descriptionId} className="min-h-6 max-w-full rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Trade amount ${amount} ${base}`}>{amount}</button>
    </TooltipTrigger>
    <span id={descriptionId} className="sr-only">{description}</span>
    {tooltipEnabled && <TooltipContent className="max-w-80 break-all">{description}</TooltipContent>}
  </Tooltip>;
}

/**
 * Trades with their supporting operation. The compact variant (market page)
 * leads with the time, which opens the operation, and colours each price by its
 * tick against the next older trade; amounts stay exact on focus.
 */
export function MarketTradesTable({ rows, identity, compact = false, tooltipsEnabled = true }: {
  rows: MarketTrade[];
  identity: MarketIdentity;
  compact?: boolean;
  tooltipsEnabled?: boolean;
}) {
  const base = assetCode(identity.base), quote = assetCode(identity.counter);
  const ticks = compact ? marketTradeTicks(rows) : [];
  return <Table className={compact ? "table-fixed text-xs" : "text-xs"} aria-label={compact ? "Market trades" : "Market trade history"}>
    <TableHeader><TableRow>
      {compact ? <TableHead className="w-24 pl-4">Time · UTC</TableHead> : <><TableHead>UTC date / time</TableHead><TableHead>Venue</TableHead></>}
      <TableHead className="px-2 text-right">Price · {quote}</TableHead>
      <TableHead className="px-2 text-right">Amount · {base}</TableHead>
      <TableHead className={cn("px-2 text-right", compact && "hidden sm:table-cell")}>{compact ? "Total" : "Amount"} · {quote}</TableHead>
      {compact ? <TableHead className="hidden w-28 pr-4 text-right md:table-cell">Venue</TableHead> : <TableHead className="px-2 text-right">Operation</TableHead>}
    </TableRow></TableHeader>
    <TableBody>{rows.map((row, index) => <TableRow key={row.id} data-slot="market-trade-row">
      {compact ? <TableCell className="py-0.5 pl-4 font-mono tabular-nums">
        <Link href={`/operations/${row.operation_id}`} prefetch={false} aria-label={`Open trade operation ${row.operation_id} at ${new Date(row.ledger_close_time).toISOString().slice(11, 19)}`} title={marketUtc(row.ledger_close_time)} className="inline-flex min-h-6 items-center rounded-sm text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"><time dateTime={row.ledger_close_time}>{new Date(row.ledger_close_time).toISOString().slice(11, 19)}</time></Link>
      </TableCell> : <><TableCell className="whitespace-nowrap"><time dateTime={row.ledger_close_time}>{marketUtc(row.ledger_close_time)}</time></TableCell><TableCell><Venue row={row} /></TableCell></>}
      <TableCell className={cn("px-2 py-0.5 text-right font-mono tabular-nums", ticks[index] === "up" && "text-success", ticks[index] === "down" && "text-destructive")} title={`Exact price ratio ${row.price.n}/${row.price.d}`}>{compact ? marketDisplayDecimal(marketRatioPrice(row.price), 12) : formatMarketDecimal(marketRatioPrice(row.price))}</TableCell>
      <TableCell className="px-2 py-0.5 text-right font-mono tabular-nums">
        <TradeAmount row={row} base={base} quote={quote} compact={compact} tooltipEnabled={tooltipsEnabled} />
      </TableCell>
      <TableCell className={cn("px-2 py-0.5 text-right font-mono tabular-nums", compact && "hidden text-muted-foreground sm:table-cell")} title={compact ? `${row.counter_amount} ${quote}` : undefined}>{compact ? shown(row.counter_amount) : formatMarketDecimal(row.counter_amount)}</TableCell>
      {compact ? <TableCell className="hidden py-0.5 pr-4 text-right text-muted-foreground md:table-cell"><Venue row={row} /></TableCell>
        : <TableCell className="px-2 text-right font-mono tabular-nums"><Link href={`/operations/${row.operation_id}`} prefetch={false} aria-label={`Open trade operation ${row.operation_id}`} title={marketUtc(row.ledger_close_time)} className="inline-flex min-h-6 items-center rounded-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">{row.operation_id}</Link></TableCell>}
    </TableRow>)}</TableBody>
  </Table>;
}
