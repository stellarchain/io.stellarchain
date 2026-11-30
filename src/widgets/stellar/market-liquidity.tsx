"use client";

import { useCallback } from "react";
import { ArrowTrendingLines20Filled } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import type { MarketIdentity } from "@/lib/market-identity";
import { marketLiquidityPath, parseMarketLiquidity, type MarketLiquidityHour } from "@/lib/market-liquidity-read";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, UNIT } from "./_parts";

const hourUtc = (value: string) => value.slice(11, 16) + " UTC";

/** Orion's reported hourly order book captures on the completed UTC window. */
export function MarketLiquidityWidget({ identity, active, index }: { identity: MarketIdentity; active: boolean; index?: number }) {
  const { base, counter } = identity;
  const path = IS_MAINNET && active ? marketLiquidityPath(identity) : null;
  const decode = useCallback((value: unknown, startedAt: number) => parseMarketLiquidity(value, { base, counter }, startedAt), [base, counter]);
  const { data, error, loading, refreshing, retry } = useExplorerRead(path, { decode, refreshInterval: 60_000 });
  const latest = data?.hours.findLast(hour => hour.spreadBps !== undefined);
  const measured = data?.hours.filter(hour => hour.state === "measured").length;

  return (
    <Widget size="medium" index={index} label="Spread and depth over 24 hours">
      <WidgetHeader icon={<ArrowTrendingLines20Filled />} tint="var(--ios-orange)" title="Spread and depth" subtitle="Orion · 24 completed UTC hours" extra={data && <LiquidityHours hours={data.hours} through={data.through} quote={data.quote} />} />
      {!IS_MAINNET && <p className="mt-auto text-xs text-tertiary">Hourly order book captures are available on Mainnet.</p>}
      {loading && <Placeholder className="mt-3 flex-1" />}
      {error && <div className="mt-1 flex min-w-0 items-center gap-2">
        <p role="status" title={error} className="truncate text-xs text-tertiary">{data ? "Showing the prior window. Refresh failed." : "Hourly observations unavailable."}</p>
        <Button type="button" variant="ghost" size="xs" onClick={retry} disabled={refreshing}>Retry</Button>
      </div>}
      {data && <div className="mt-2 flex min-h-0 flex-1 items-stretch gap-4">
        <div className="flex w-[8.5rem] shrink-0 flex-col justify-center">
          {latest ? <>
            <div className="flex items-baseline gap-1">
              <span className={`${HERO} tabular`}>{latest.spreadBps}</span>
              <span className={UNIT}>bps</span>
            </div>
            <p className={META}>Latest spread · {hourUtc(latest.start)}</p>
          </> : <p className={META}>No spread reported</p>}
          <p className={META}>{measured} of {data.hours.length} hours measured</p>
          <p className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[10px] leading-none text-tertiary">
            <span className="flex items-center gap-1"><span aria-hidden className="size-1.5 rounded-full bg-ios-green" />Bids</span>
            <span className="flex items-center gap-1"><span aria-hidden className="size-1.5 rounded-full bg-ios-red" />Asks</span>
            <span className="flex items-center gap-1"><span aria-hidden className="h-[2px] w-2.5 rounded-full bg-ios-orange" />Spread</span>
          </p>
        </div>
        <LiquidityChart hours={data.hours} quote={data.quote} />
      </div>}
    </Widget>
  );
}

function LiquidityChart({ hours, quote }: { hours: MarketLiquidityHour[]; quote: string }) {
  const depths = hours.map(hour => ({ bid: Number(hour.bidDepth ?? 0), ask: Number(hour.askDepth ?? 0) }));
  const spreads = hours.map(hour => hour.spreadBps === undefined ? null : Number(hour.spreadBps));
  const deepest = Math.max(1, ...depths.map(({ bid, ask }) => bid + ask));
  const widest = Math.max(1, ...spreads.map(spread => spread ?? 0));
  const y = (spread: number) => 94 - (spread / widest) * 82;
  return <div role="img" aria-label={`Quote depth in ${quote} and spread in basis points across 24 hours. Gaps indicate unavailable observations.`} className="relative min-w-0 flex-1">
    <div aria-hidden className="absolute inset-0 flex items-end gap-[2px]">
      {depths.map(({ bid, ask }, index) => <span key={hours[index].start} className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[2px]" style={{ height: `${((bid + ask) / deepest) * 62}%` }}>
        <span className="bg-ios-red/55" style={{ flexGrow: ask }} />
        <span className="bg-ios-green/55" style={{ flexGrow: bid }} />
      </span>)}
    </div>
    <svg aria-hidden viewBox={`0 0 ${hours.length} 100`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
      {spreads.map((spread, index) => {
        if (spread === null) return null;
        const previous = spreads[index - 1];
        return <g key={hours[index].start} stroke="var(--ios-orange)" strokeWidth={1.6} strokeLinecap="round">
          <line x1={previous == null ? index + 0.35 : index - 0.5} y1={previous == null ? y(spread) : y(previous)}
            x2={index + 0.5} y2={y(spread)} vectorEffect="non-scaling-stroke" />
        </g>;
      })}
    </svg>
  </div>;
}

function LiquidityHours({ hours, through, quote }: { hours: MarketLiquidityHour[]; through: string; quote: string }) {
  return <Dialog>
    <DialogTrigger asChild><Button type="button" variant="ghost" size="xs">Hourly detail</Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Hourly spread and depth</DialogTitle>
        <DialogDescription>Orion’s hourly UTC captures from the first 200 order book levels. Prices are {quote} per base unit. Depth is {quote} within 2% of midpoint. Window through <time dateTime={through}>{through.slice(0, 10)} {hourUtc(through)}</time>.</DialogDescription>
      </DialogHeader>
      <ol className="min-h-0 overflow-y-auto divide-y divide-border in-[.dark]:divide-white/10">
        {[...hours].reverse().map(hour => <li key={hour.start} className="py-2 pr-2">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <time dateTime={hour.start} className="text-xs font-medium">{hour.start.slice(0, 10)} {hourUtc(hour.start)}</time>
            <span className="text-xs text-tertiary">{hour.spreadBps !== undefined ? `${hour.spreadBps} bps${hour.complete ? "" : " · Partial capture"}` : hour.state === "unusable" && (!!hour.bid !== !!hour.ask) ? "One-sided book" : hour.state === "not reported" ? "Outside Orion’s window" : hour.state === "missing" ? "Observation missing" : "Observation unusable"}</span>
          </div>
          {hour.capture && <p className="mt-1 text-xs text-tertiary">Captured <time dateTime={hour.capture}>{hour.capture}</time> · Ledger {hour.ledger}</p>}
          {(hour.bid || hour.ask) && <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-xs">
            {[["Best bid", hour.bid], ["Best ask", hour.ask], ["Midpoint", hour.midpoint], ["Bid depth", hour.bidDepth], ["Ask depth", hour.askDepth]].map(([label, value]) => <div key={label} className="contents">
              <dt className="text-tertiary">{label}</dt><dd className="break-all font-mono tabular-nums">{value ?? "Unavailable"}</dd>
            </div>)}
          </dl>}
        </li>)}
      </ol>
    </DialogContent>
  </Dialog>;
}
