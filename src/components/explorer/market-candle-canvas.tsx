"use client";

import { useCallback, useMemo } from "react";
import { marketChartValue, type MarketHistory } from "@/lib/market-detail";
import PriceCanvas, { type PriceBar } from "./price-canvas";

type Row = MarketHistory["records"][number];

/** A market's history on the shared price canvas: rows on the history's UTC grid, with base-asset volume. */
export default function MarketCandleCanvas({ records, times, resolution, style, reset, label, onCrosshair }: {
  records: MarketHistory["records"]; times: readonly number[]; resolution: number; style: "candles" | "area"; reset: number; label: string;
  /** The selected bucket's row (null when it has no trades) and start; time is null when nothing is selected. */
  onCrosshair: (row: Row | null, time: number | null) => void;
}) {
  const rows = useMemo(() => {
    const byTime = new Map(records.map(row => [Number(row.timestamp), row]));
    return times.map(time => byTime.get(time) ?? null);
  }, [records, times]);
  const bars = useMemo(() => rows.map((row): PriceBar | null => {
    if (!row) return null;
    const bar = { open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close) };
    return Object.values(bar).every(value => Number.isFinite(value) && value > 0) ? { ...bar, volume: Number(row.base_volume) } : null;
  }), [rows]);
  const crosshair = useCallback((index: number | null) => onCrosshair(index === null ? null : rows[index], index === null ? null : times[index]), [onCrosshair, rows, times]);
  return <PriceCanvas times={times} bars={bars} resolution={resolution} style={style} reset={reset} label={label} slot="market-candle-canvas" format={marketChartValue} onCrosshair={crosshair} />;
}
