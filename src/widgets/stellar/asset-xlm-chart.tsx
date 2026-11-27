"use client";

import { AssetIcon } from "@/components/explorer/asset-icon";
import { Suspense } from "react";
import { CexCandleCanvasLazy } from "@/components/explorer/cex-candle-canvas-lazy";
import { CEX_DEFAULT_INTERVAL, CEX_RANGES, cexUtc, type useCexPriceChart } from "@/components/explorer/cex-price-chart";
import { Button } from "@/components/ui/button";
import { cexPriceLabel, type CexRange } from "@/lib/cex-prices";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Segmented } from "@/widgets/stellar/_controls";
import { ChangePill, OpenLink, Placeholder, StatusPill } from "./_parts";

/** Stellar · extra large. XLM's centralized-exchange reference price in USD: the live quote with rolling digits over interactive candles or an area; pick a range and a style, move across the chart to read a candle's open, high, low and close. */
export function AssetXlmChartWidget({
  index,
  className,
  chart,
  historyHref,
}: {
  index?: number;
  className?: string;
  /** The chart's state, owned by the board so the readings beside it describe the same candles. */
  chart: ReturnType<typeof useCexPriceChart>;
  historyHref?: string;
}) {
  const { records, history, latest, spot, bar, quote, change } = chart;
  const stale = chart.stale || history.data?.stale || latest.stale;
  return (
    <Widget size="xlarge" index={index} className={cn("@max-[420px]:row-span-3", className)}>
      <div role="region" aria-label="XLM reference price" data-slot="cex-price-widget" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<AssetIcon asset="XLM" className="size-7" />}
          tint="var(--chip-bg)"
          title={
            <h2>
              Stellar <span className="font-normal text-tertiary">XLM / {quote}</span>
            </h2>
          }
          subtitle="Centralized exchange reference · Orion"
          extra={
            <div className="flex shrink-0 items-center gap-1.5">
              <Segmented size="small" aria-label="Price chart style" className="hidden min-[480px]:inline-flex" value={chart.style} onChange={(value) => chart.update({ style: String(value) })} options={[{ value: "candles", label: "Candles" }, { value: "area", label: "Area" }]} />
              {historyHref && <OpenLink href={historyHref} label="Open XLM price history" />}
            </div>
          }
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex items-baseline gap-2">
            {spot ? (
              <AnimatedNumber
                value={spot.price}
                prefix={quote === "USD" ? "$" : ""}
                format={{ minimumFractionDigits: 5, maximumFractionDigits: 5 }}
                className="text-[34px] leading-none font-semibold tracking-tight text-heading"
              />
            ) : latest.error ? (
              <span className="text-[34px] leading-none font-semibold tracking-tight text-heading">—</span>
            ) : (
              <Placeholder className="h-[34px] w-40" />
            )}
            <ChangePill value={change} />
            {change !== undefined && <span className="text-[11px] text-tertiary">24h</span>}
            {stale && <StatusPill tone="yellow">Stale reference</StatusPill>}
          </div>
          <Segmented
            size="small"
            aria-label="Price range"
            value={chart.range}
            onChange={(value) => chart.update({ range: String(value), interval: CEX_DEFAULT_INTERVAL[value as CexRange] })}
            options={CEX_RANGES.map(([value, label]) => ({ value, label }))}
          />
        </div>
        {/* The candle's time takes its own line on a phone, so the four prices are never cut off. */}
        <p className="mt-1.5 flex flex-wrap gap-x-3 overflow-hidden font-mono text-[11px] leading-[18px] text-tertiary tabular" aria-live="off">
          {bar ? (
            <>
              <span className="font-sans whitespace-nowrap max-sm:w-full">{cexUtc(bar.timestamp)}</span>
              {(["open", "high", "low", "close"] as const).map((key) => (
                <span key={key} className="whitespace-nowrap">
                  {key[0].toUpperCase()} <span className="text-heading">{cexPriceLabel(bar[key], quote)}</span>
                </span>
              ))}
            </>
          ) : history.loading ? (
            <span className="font-sans">Loading candles…</span>
          ) : (
            <span className="font-sans">{latest.error ? "Current quote unavailable" : "No candle observations returned"}</span>
          )}
        </p>
        <div className="relative -mx-4 mt-2 min-h-0 flex-1">
          {history.error ? (
            <div className="absolute inset-x-4 inset-y-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-fill-quaternary px-4 text-center">
              <p className="text-[13px] font-medium text-heading">Price history unavailable</p>
              <p className="max-w-sm text-[11px] text-tertiary">{history.error}</p>
              <Button variant="outline" size="xs" onClick={history.retry}>
                Try again
              </Button>
            </div>
          ) : history.loading ? (
            <Placeholder className="absolute inset-x-4 inset-y-0 rounded-xl" />
          ) : records.length ? (
            // The canvas loads on demand; the widget holds its space meanwhile.
            <Suspense fallback={<Placeholder className="absolute inset-x-4 inset-y-0 rounded-xl" />}>
              <CexCandleCanvasLazy
                records={records}
                quote={quote}
                style={chart.style}
                reset={chart.resetKey}
                onCrosshair={chart.setCrosshair}
                onVisibleRange={(range) => chart.setVisibleRange((old) => (old?.from === range?.from && old?.to === range?.to ? old : range))}
                className="absolute inset-0 h-full"
              />
            </Suspense>
          ) : (
            <div className="absolute inset-x-4 inset-y-0 flex flex-col items-center justify-center gap-1 rounded-xl bg-fill-quaternary text-center">
              <p className="text-[13px] font-medium text-heading">No price observations</p>
              <p className="text-[11px] text-tertiary">No prices were observed in this period.</p>
            </div>
          )}
        </div>
        <div className="-mx-4 -mb-4 flex items-center justify-between gap-3 px-4 pt-1.5 pb-3 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">
            {records.length.toLocaleString("en-US")} candles · {chart.interval} · UTC
            {chart.missingIntervals > 0 ? ` · ${chart.missingIntervals.toLocaleString("en-US")} missing` : ""}
            {history.data?.coverage.complete === false ? " · partial source coverage" : ""}
          </span>
          <span className="hidden shrink-0 sm:inline">Reference prices, not Stellar DEX executions · the current candle is incomplete</span>
        </div>
      </div>
    </Widget>
  );
}
