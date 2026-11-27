"use client";

import { useCallback, useMemo } from "react";
import { CEX_INTERVAL_SECONDS, cexPriceLabel, type CexCandle, type CexQuote } from "@/lib/cex-prices";
import { CHART_CANDLES } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";
import PriceCanvas, { type PriceBar } from "./price-canvas";

/** Beyond this many buckets the candles are drawn side by side instead of on a time grid. */
const MAX_GRID = 20000;

/**
 * XLM reference candles on the shared price canvas. Candles sit on a UTC grid
 * from the first to the last, so missing intervals stay visible gaps; the
 * reported volume is not per-candle, so no volume pane is drawn.
 */
export default function CexCandleCanvas({ records, quote, style, reset, onCrosshair, onVisibleRange, className }: {
  records: CexCandle[]; quote: CexQuote; style: "candles" | "area"; reset: number;
  /** Replaces the default chart height, for a widget that gives the canvas its free space. */
  className?: string;
  onCrosshair: (bar: CexCandle | null) => void;
  /** Visible window as Unix seconds of the first and last visible candle. */
  onVisibleRange: (range: { from: number; to: number } | null) => void;
}) {
  const resolution = (records[0] ? CEX_INTERVAL_SECONDS[records[0].interval] : 86400) * 1000;
  const grid = useMemo(() => {
    if (!records.length) return { times: [] as number[], candles: [] as (CexCandle | null)[] };
    const first = records[0].unix_ts * 1000, count = Math.round((records.at(-1)!.unix_ts * 1000 - first) / resolution) + 1;
    if (count > MAX_GRID) return { times: records.map(record => record.unix_ts * 1000), candles: records };
    const candles: (CexCandle | null)[] = new Array(count).fill(null);
    for (const record of records) candles[Math.round((record.unix_ts * 1000 - first) / resolution)] = record;
    return { times: Array.from({ length: count }, (_, index) => first + index * resolution), candles };
  }, [records, resolution]);
  const bars = useMemo(() => grid.candles.map((candle): PriceBar | null => candle && { open: candle.open, high: candle.high, low: candle.low, close: candle.close }), [grid]);
  const format = useCallback((value: number) => cexPriceLabel(value, quote), [quote]);
  const crosshair = useCallback((index: number | null) => onCrosshair(index === null ? null : grid.candles[index] ?? null), [onCrosshair, grid]);
  const visible = useCallback((range: { from: number; to: number } | null) => onVisibleRange(range && { from: range.from / 1000, to: range.to / 1000 }), [onVisibleRange]);
  return <div className={cn("relative w-full", className ?? CHART_CANDLES)}>
    <PriceCanvas times={grid.times} bars={bars} resolution={resolution} style={style} reset={reset} slot="cex-candle-canvas" format={format} onCrosshair={crosshair} onVisibleRange={visible}
      label="Interactive XLM price chart; exact OHLC values are available in View price data" />
  </div>;
}
