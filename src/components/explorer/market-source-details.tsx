"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ChevronDown16Regular, ChevronLeft16Regular, ChevronRight16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatMarketDecimal, type AssetMarket, type AssetMarketPage } from "@/lib/asset-markets";
import type { MarketIdentity } from "@/lib/market-identity";
import { assetCode } from "@/lib/explorer-discovery";
import { marketUtc, marketVenue, type MarketHistory } from "@/lib/market-detail";
import { chartTimeText } from "@/lib/market-chart";
import { number } from "@/lib/stellar-model";
import { CopyButton } from "./entity-controls";
import { MarketPanelHeader } from "./market-panel";

/** Where the page's figures come from: identities, source, observation time and window, and the exact daily rows. */
export function MarketSourceDetails({ identity, row, others, coverage, history, historyKey, open, onOpenChange }: {
  identity: MarketIdentity; row?: AssetMarket; /** Venues that report the pair but are not in `row`'s figures. */ others: readonly string[]; coverage?: AssetMarketPage["coverage"];
  history?: MarketHistory; historyKey?: string; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Source", value: "Orion" },
    { label: "Figures from", value: row ? marketVenue(row.venue) : "None reported" },
    ...(others.length ? [{ label: "Other venues", value: `${others.map(marketVenue).join(", ")} · not included` }] : []),
    { label: "Observed", value: row?.observed_at ? marketUtc(row.observed_at) : "Unavailable" },
    { label: "Ledger", value: row?.source_ledger != null ? <Link href={`/ledgers/${row.source_ledger}`} className="underline-offset-4 hover:underline" prefetch={false}>#{number(row.source_ledger)}</Link> : "Unavailable" },
    { label: "Activity window", value: coverage?.from && coverage.through ? `${marketUtc(coverage.from)} – ${marketUtc(coverage.through)}` : coverage?.window ? `Rolling ${coverage.window}` : "Unreported" },
    { label: "Price unit", value: `${assetCode(identity.counter)} per ${assetCode(identity.base)}` },
  ];
  return <Card id="market-details" role="region" aria-label="Market details" className="min-w-0 scroll-mt-28 gap-0 py-0 [--card-spacing:var(--explorer-section-gap)]">
    <MarketPanelHeader><CardTitle><h2>Market details</h2></CardTitle></MarketPanelHeader>
    <CardContent className="flex min-w-0 flex-col gap-4 px-4 py-4">
      <dl className="grid min-w-0 grid-cols-2 gap-4 text-xs lg:grid-cols-4">
        {[{ label: "Base asset", value: identity.base }, { label: "Quote asset", value: identity.counter }].map(item => <div key={item.label} className="col-span-2 flex min-w-0 flex-col gap-1">
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="flex min-w-0 items-start gap-1"><Link href={"/assets/" + encodeURIComponent(item.value === "native" ? "XLM" : item.value)} prefetch={false} className="min-w-0 break-all py-1 font-mono underline-offset-4 hover:underline">{item.value === "native" ? "XLM · native" : item.value}</Link><CopyButton value={item.value} label={`Copy ${item.label.toLowerCase()} ID`} iconOnly /></dd>
        </div>)}
        {facts.map(item => <div key={item.label} className="flex min-w-0 flex-col gap-1"><dt className="text-muted-foreground">{item.label}</dt><dd className="break-words">{item.value}</dd></div>)}
      </dl>
      <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">Activity follows Orion’s rolling window; the chart combines reported order-book and pool trades.{history && history.complete !== true && " Daily history is partial or its coverage is unreported."}{history?.originVerified === false && " Issuer-origin evidence is incomplete, so the full market lifetime is unverified."}</p>
      {!!history?.records.length && <Collapsible open={open} onOpenChange={onOpenChange} className="flex min-w-0 flex-col gap-3 border-t pt-4">
        <CollapsibleTrigger asChild><Button variant="outline" size="sm" className="self-start [&[data-state=open]>svg]:rotate-180">{history.resolution < 86400000 ? "5-minute" : "Daily"} observations<ChevronDown16Regular data-icon="inline-end" className="transition-transform" /></Button></CollapsibleTrigger>
        <CollapsibleContent><DailyObservations key={historyKey} identity={identity} history={history} /></CollapsibleContent>
      </Collapsible>}
    </CardContent>
  </Card>;
}

function DailyObservations({ identity, history }: { identity: MarketIdentity; history: MarketHistory }) {
  const [selected, setSelected] = useState(0), viewport = useRef<HTMLDivElement>(null);
  const page = Math.min(selected, Math.max(0, Math.ceil(history.records.length / 50) - 1));
  const start = page * 50, rows = history.records.slice(start, start + 50);
  const choose = (next: number) => { setSelected(next); if (viewport.current) viewport.current.scrollTop = 0; };
  const intraday = history.resolution < 86400000, unit = intraday ? "5-minute" : "daily";
  return <section aria-label={intraday ? "5-minute observations" : "Daily observations"} className="flex min-w-0 flex-col gap-2">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium">Exact daily rows</h3><div className="flex items-center gap-1">
      <span className="px-1 text-xs text-muted-foreground tabular-nums">{number(start + 1)}–{number(start + rows.length)} of {number(history.records.length)}</span>
      <Button variant="ghost" size="icon-sm" aria-label={`Previous ${unit} observations`} disabled={page === 0} onClick={() => choose(page - 1)}><ChevronLeft16Regular /></Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Next ${unit} observations`} disabled={start + rows.length >= history.records.length} onClick={() => choose(page + 1)}><ChevronRight16Regular /></Button>
    </div></div>
    <div id="market-observations" ref={viewport} className="max-h-80 scroll-mt-28 overflow-auto rounded-lg border outline-none focus-visible:ring-2 focus-visible:ring-ring" tabIndex={0} aria-label={`${intraday ? "5-minute" : "Daily"} observations table`}>
      <Table aria-label={`Exact market ${unit} observations`}><TableHeader className="sticky top-0 z-10 bg-card"><TableRow>{[intraday ? "UTC time" : "UTC date", "Open", "High", "Low", "Close", "VWAP", `Volume · ${assetCode(identity.base)}`, `Volume · ${assetCode(identity.counter)}`, "Trades"].map((label, index) => <TableHead key={label} className={index ? "text-right" : undefined}>{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.map(row => <TableRow key={row.timestamp}><TableCell className="whitespace-nowrap">{chartTimeText(Number(row.timestamp), history.resolution)}</TableCell>{[row.open, row.high, row.low, row.close, row.avg, row.base_volume, row.counter_volume, row.trade_count].map((value, index) => <TableCell key={index} className="text-right font-mono text-xs tabular-nums">{formatMarketDecimal(value)}</TableCell>)}</TableRow>)}</TableBody></Table>
    </div>
  </section>;
}
