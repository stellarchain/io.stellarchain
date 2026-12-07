"use client";

import { useCallback, useMemo, useState } from "react";
import {
  ArrowCounterclockwise16Regular,
  DataLine16Regular,
  DataWhisker20Regular,
  Table16Regular,
} from "@fluentui/react-icons";
import { CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { assetCode } from "@/lib/explorer-discovery";
import type { MarketIdentity } from "@/lib/market-identity";
import { marketChartRange, marketDisplayChange, marketDisplayDecimal, type MarketHistoryRange, type MarketHistory } from "@/lib/market-detail";
import { chartTimeText } from "@/lib/market-chart";
import { compact } from "@/lib/stellar-model";
import type { useMarketHistory } from "@/hooks/use-market-history";
import { cn } from "@/lib/utils";
import { useAccountQuery } from "./account-query";
import { MarketPanel, MarketPanelHeader } from "./market-panel";
import { MarketHistoryControls } from "./market-history-controls";
import { RecordEmpty, RecordStatus } from "./record-feed";
import CandleCanvas from "./market-candle-canvas";

const PLOT = "min-h-80 sm:min-h-[420px]", DAY = 86400000;

export function MarketHistoryChart({ identity, history, range, onInspect }: { identity: MarketIdentity; history: ReturnType<typeof useMarketHistory>; range: MarketHistoryRange; onInspect: () => void }) {
  const { params, change } = useAccountQuery();
  const style = params.get("chart_style") === "area" ? "area" : "candles";
  const [reset, setReset] = useState(0), [hover, setHover] = useState<{ row: MarketHistory["records"][number] | null; time: number } | null>(null);
  const crosshair = useCallback((row: MarketHistory["records"][number] | null, time: number | null) => setHover(time === null ? null : { row, time }), []);
  const rows = useMemo(() => history.data?.records ?? [], [history.data?.records]);
  // Daily buckets for most ranges; the week reads 5-minute buckets.
  const resolution = history.data?.resolution ?? DAY, intraday = resolution < DAY, unit = intraday ? "5-minute" : "daily";
  // A selected bucket without trades says so instead of showing the latest bucket's values.
  const hovered = hover && (!hover.row || rows.some(row => row.timestamp === hover.row!.timestamp)) ? hover : null;
  const selected = hovered ? hovered.row : rows.at(-1) ?? null;
  const selectedTime = hovered ? chartTimeText(hovered.time, resolution) : selected ? chartTimeText(Number(selected.timestamp), resolution) : null;
  const times = useMemo(() => (history.data?.points ?? []).map(point => point.time), [history.data?.points]);
  const clipped = useMemo(() => marketChartRange(rows.map(row => ({ open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close) })))?.clipped ?? false, [rows]);
  const base = assetCode(identity.base), quote = assetCode(identity.counter);
  const move = selected ? (Number(selected.close) - Number(selected.open)) / Number(selected.open) * 100 : null;
  return <MarketPanel role="region" aria-label="Market price history">
    <MarketPanelHeader>
      {/* Phones: title and view tools share the first row, periods take the second. */}
      <div className="flex min-w-0 flex-1 items-baseline gap-2 sm:flex-none"><CardTitle><h2>Price</h2></CardTitle><CardDescription className="truncate text-xs">{quote} per {base}<span className="hidden sm:inline"> · {unit}, UTC</span></CardDescription></div>
      {/* `contents` on phones lets the order classes split tools and periods across rows; from sm they group at the right. */}
      <div className="contents sm:ml-auto sm:flex sm:min-w-0 sm:flex-wrap sm:items-center sm:justify-end sm:gap-2">
      <MarketHistoryControls range={range} className="order-last w-full sm:order-none sm:w-auto" />
      <div className="flex items-center gap-1 sm:order-last">
        <ToggleGroup type="single" size="sm" variant="outline" value={style} aria-label="Market chart style" onValueChange={value => value && change({ chart_style: value === "candles" ? null : value })}>
          <ToggleGroupItem value="candles" aria-label="Candlestick chart" title="Candles"><DataWhisker20Regular /></ToggleGroupItem>
          <ToggleGroupItem value="area" aria-label="Line chart" title="Line"><DataLine16Regular /></ToggleGroupItem>
        </ToggleGroup>
        <Button variant="ghost" size="icon-sm" aria-label={`Inspect ${unit} observations`} title={`Inspect ${unit} observations`} disabled={!rows.length} onClick={onInspect}><Table16Regular /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Reset market chart view" title="Reset chart view" onClick={() => setReset(value => value + 1)}><ArrowCounterclockwise16Regular /></Button>
      </div>
      </div>
    </MarketPanelHeader>
    <CardContent className="flex min-w-0 flex-1 flex-col px-0">
      {history.error && <div className="px-4 pt-3"><RecordStatus label="price history" error={history.error} retry={history.retry} stale={history.stale} /></div>}
      {history.loading ? <Skeleton className={cn("m-4 flex-1", PLOT)} />
        : !rows.length ? history.error ? null : <RecordEmpty title={`No ${unit} prices returned`} description="No trade observations are available for this period." className={cn("flex-1 py-6", PLOT)} />
        : <div className={cn("relative flex-1", PLOT)}>
          <CandleCanvas key={`${identity.base}:${identity.counter}:${range}:${params.get("market_from")}:${params.get("market_to")}`} records={rows} times={times} resolution={resolution} style={style} reset={reset} onCrosshair={crosshair}
            label={`${base} ${unit} price in ${quote}. ${rows.length} of ${history.data?.points.length ?? 0} completed ${intraday ? "5-minute buckets" : "UTC days"} observed; missing ${intraday ? "buckets" : "days"} remain gaps. Drag to pan and scroll to zoom, or focus the chart and use the arrow keys to step through ${intraday ? "buckets" : "days"} and plus or minus to zoom; exact values are available in Market details.`} />
          {/* The hovered bucket (or the latest) reads over the plot; the scale leaves room at the top. */}
          <div aria-label="Selected candle values" className="pointer-events-none absolute left-4 right-20 top-3 z-10 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono text-[0.6875rem] tabular-nums">
            {selectedTime && <span className="text-muted-foreground">{selectedTime}</span>}
            {hovered && !selected && <span className="text-muted-foreground">{intraday ? "No trades in these 5 minutes" : "No trades this UTC day"}</span>}
            {selected && <>
              {[["O", selected.open], ["H", selected.high], ["L", selected.low], ["C", selected.close]].map(([label, value]) => <span key={label} title={value}><span className="text-muted-foreground">{label} </span>{marketDisplayDecimal(value)}</span>)}
              <span className={cn(move !== null && move > 0 && "text-success", move !== null && move < 0 && "text-destructive")}>{marketDisplayChange(move)}</span>
              <span title={`${selected.base_volume} ${base}`} className="hidden sm:inline"><span className="text-muted-foreground">Vol </span>{compact(Number(selected.base_volume))} {base}</span>
            </>}
          </div>
        </div>}
      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-4 py-2 text-[0.6875rem] text-muted-foreground">
        <span className="tabular-nums" aria-label="Displayed market history period">{history.data ? history.data.from < history.data.to ? `${chartTimeText(history.data.from, resolution)} – ${chartTimeText(history.data.to - resolution, resolution)} · UTC` : intraday ? "No completed 5-minute buckets" : "No completed UTC days" : "Completed buckets · UTC"}</span>
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          {clipped && <span>Outlier wicks run past the edge; select a {intraday ? "bucket" : "day"} for its exact high and low.</span>}
          {history.data?.originVerified === false && <span>Historical start is unverified.</span>}
          {history.data && history.data.complete !== true && <span>{history.data.complete === false ? `Partial ${unit} history.` : `${intraday ? "5-minute" : "Daily"} history coverage is unreported.`}</span>}
        </span>
      </footer>
    </CardContent>
  </MarketPanel>;
}
