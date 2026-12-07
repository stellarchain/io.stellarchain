"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown16Regular } from "@fluentui/react-icons";
import { AssetIcon } from "./asset-icon";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { assetCode, type Pool } from "@/lib/explorer-discovery";
import { entityHref, number, shorten } from "@/lib/stellar-model";
import { formatMarketDecimal, marketRange, marketTrendChange, marketTrendGap, type AssetMarket, type AssetMarketPage, type MarketTrend } from "@/lib/asset-markets";
import { marketHref, marketLabel } from "@/lib/market-identity";
import { marketDisplayChange, marketDisplayDecimal, marketUtc } from "@/lib/market-detail";
import { cn } from "@/lib/utils";

export function MarketAssetLink({ asset }: { asset: string }) {
  return <Link href={entityHref({ kind: asset.startsWith("C") && !asset.includes(":") ? "contract" : "asset", id: asset === "native" ? "XLM" : asset })}
    title={asset} aria-description={asset === "native" ? "Stellar native asset · XLM" : asset} prefetch={false}
    className="min-h-6 min-w-0 truncate rounded-sm font-mono text-xs leading-6 text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">
    {asset === "native" ? "native" : shorten(asset.includes(":") ? asset.split(":")[1] : asset, 4)}
  </Link>;
}
export function PairIcons({ base, counter, large = false, small = false }: { base: string; counter: string; large?: boolean; small?: boolean }) {
  const size = large ? "size-10 sm:size-12" : small ? "size-6" : "size-7";
  // The ring separates the outlines. An opaque backing also covers the rear icon
  // under a transparent logo or letter fallback.
  const icon = cn(size, "ring-2", large ? "bg-widget-page ring-widget-page" : "bg-widget-surface ring-widget-surface");
  // A code's first letters stand in for a missing logo: sized to stay clear of the neighbour's overlap.
  const letters = large ? "[&_[data-slot=avatar-fallback]]:text-sm" : small ? "[&_[data-slot=avatar-fallback]]:text-[9px]" : "[&_[data-slot=avatar-fallback]]:text-[10px]";
  return <span className={cn("flex shrink-0 [&_[data-slot=avatar-fallback]]:font-semibold [&_[data-slot=avatar-fallback]]:tracking-tight", letters, small ? "[&>*+*]:-ml-1.5" : "[&>*+*]:-ml-2")} aria-hidden="true">
    <AssetIcon asset={base} className={icon} />
    <AssetIcon asset={counter} className={icon} />
  </span>;
}
export function MarketChange({ value, large = false }: { value: number | null; large?: boolean }) {
  const direction = value === null || !Number.isFinite(value) || value === 0 ? null : value > 0 ? "up" : "down";
  return <span title={value === null ? "24h change unavailable" : `${value}%`} className={cn("inline-flex items-center gap-0.5 whitespace-nowrap font-medium tabular-nums", large ? "text-xl sm:text-2xl" : "text-xs", direction === "up" && "text-success", direction === "down" && "text-destructive", value === null && "text-muted-foreground")}>
    {direction && <span aria-hidden="true">{direction === "up" ? "↗" : "↘"}</span>}{marketDisplayChange(value)}
  </span>;
}

/**
 * Seven-day line of daily average prices, drawn as plain SVG so a long table
 * stays light. Days without an observation break the line; an isolated day is
 * a dot. Only a complete window lets a gap read as "no trades".
 */
export function TrendLine({ trend, label }: { trend: MarketTrend; label: string }) {
  const { points } = trend;
  const known = points.filter((value): value is number => value !== null && value > 0);
  if (known.length < 2) return <span className="text-xs text-muted-foreground" title={marketTrendGap(trend)}>—</span>;
  const width = 80, height = 24, pad = 2, min = Math.min(...known), max = Math.max(...known);
  const x = (index: number) => pad + (index / Math.max(1, points.length - 1)) * (width - pad * 2);
  const y = (value: number) => max === min ? height / 2 : pad + (1 - (value - min) / (max - min)) * (height - pad * 2);
  const segments: { x: number; y: number }[][] = [[]];
  points.forEach((value, index) => {
    if (value === null || !(value > 0)) { if (segments.at(-1)!.length) segments.push([]); return; }
    segments.at(-1)!.push({ x: x(index), y: y(value) });
  });
  const change = marketTrendChange(points);
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className={cn("ml-auto h-6 w-20 overflow-visible", change === null || change === 0 ? "text-muted-foreground" : change > 0 ? "text-success" : "text-destructive")}>
    {segments.filter(segment => segment.length).map((segment, index) => segment.length === 1
      ? <circle key={index} cx={segment[0].x} cy={segment[0].y} r={1.5} fill="currentColor" />
      : <polyline key={index} points={segment.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
  </svg>;
}

/** 24h low–high track with the last price marked; exact values stay in its label. */
export function RangeBar({ row, className, large = false }: { row: Pick<AssetMarket, "price" | "low_24h" | "high_24h" | "base_asset" | "counter_asset">; className?: string; large?: boolean }) {
  const range = marketRange(row);
  if (!range) return <span className="text-xs text-muted-foreground" title="24h low and high are unavailable">—</span>;
  const unit = `${assetCode(row.counter_asset)} per ${assetCode(row.base_asset)}`;
  const description = `24h low ${formatMarketDecimal(range.low)}, high ${formatMarketDecimal(range.high)}, last ${formatMarketDecimal(range.price)} ${unit}`;
  return <div role="img" aria-label={description} title={description} className={cn("ml-auto flex w-24 flex-col gap-1", large && "gap-2", className)}>
    <span className={cn("relative rounded-full bg-fill-secondary", large ? "h-1.5" : "h-1")}>
      <span className="absolute inset-y-0 left-0 rounded-full bg-ios-blue/45" style={{ width: `${range.position * 100}%` }} />
      <span className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ios-blue ring-2 ring-widget-surface", large ? "size-3" : "size-2")} style={{ left: `${range.position * 100}%` }} />
    </span>
    <span className={cn("flex justify-between gap-2 leading-none tabular-nums text-muted-foreground", large ? "text-xs" : "text-[0.625rem]")}>
      {/* Seven characters each in a table cell, so the pair stays inside its 96px track; the label carries the exact values. */}
      <span>{marketDisplayDecimal(range.low, large ? 9 : 7)}</span><span>{marketDisplayDecimal(range.high, large ? 9 : 7)}</span>
    </span>
  </div>;
}
/**
 * One-line pair identity for dense tables: the pair link, then each asset's
 * issuer (a code alone does not identify an asset). Wraps only when narrow;
 * every link keeps a 24px hit height.
 */
function PairIdentityLine({ base, counter, link }: { base: string; counter: string; link: ReactNode }) {
  return <div className="flex min-w-0 items-center gap-2">
    <span className="hidden xl:inline-flex"><PairIcons base={base} counter={counter} small /></span>
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      {link}
      <span className="flex min-w-0 items-center gap-1"><MarketAssetLink asset={base} /><span className="text-xs text-muted-foreground">/</span><MarketAssetLink asset={counter} /></span>
    </div>
  </div>;
}
export function MarketPairIdentity({ row }: { row: Pick<AssetMarket, "base_asset" | "counter_asset" | "venue"> }) {
  const pair = marketLabel({ base: row.base_asset, counter: row.counter_asset });
  return <PairIdentityLine base={row.base_asset} counter={row.counter_asset} link={
    <Link href={marketHref(row.base_asset, row.counter_asset)} prefetch={false} aria-label={`Open market ${pair}`} className="flex min-h-6 min-w-0 items-center rounded-sm text-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      <span className="truncate">{assetCode(row.base_asset)} <span className="font-normal text-muted-foreground">/</span> {assetCode(row.counter_asset)}</span>
    </Link>} />;
}
export function PoolPairIdentity({ pool }: { pool: Pick<Pool, "id" | "reserves"> }) {
  const [base, counter] = pool.reserves.map(reserve => reserve.asset);
  return <PairIdentityLine base={base} counter={counter} link={
    <Link href={`/liquidity-pools/${pool.id}`} prefetch={false} aria-label={`Open pool market ${marketLabel({ base, counter })} ${pool.id}`} className="min-h-6 truncate rounded-sm text-sm font-semibold leading-6 outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">{assetCode(base)} <span className="font-normal text-muted-foreground">/</span> {assetCode(counter)}</Link>} />;
}
/** Coverage and provenance of loaded markets, shown inline in the feed's status bar. */
export function MarketCoverage({ page }: { page?: AssetMarketPage }) {
  if (!page) return null;
  const c = page.coverage;
  return <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
    {c?.complete !== true && <span>Market activity coverage is incomplete.</span>}
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="xs">Source details<ChevronDown16Regular data-icon="inline-end" /></Button></PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
        <p>Source: Orion · Stellar {EXPLORER_NETWORK.label}.{c?.from && c.through && <> {marketUtc(c.from)} – {marketUtc(c.through)}.</>}{c?.source_ledger !== undefined && <> Ledger #{number(c.source_ledger)}.</>}</p>
        <p>Complete Soroban DEX coverage is not established by this index. Recorded prices are observations, not executable quotes.</p>
      </PopoverContent>
    </Popover>
  </span>;
}
