"use client";

import { formatUtcDay } from "@/lib/date-format";
import { useCallback, useState } from "react";
import { cn } from "@/lib/utils";
import { assetPriceWindow, assetDistribution, exactAssetAmount } from "@/lib/asset-detail-model";
import { directoryObservedSupply, formatPrice, priceRouteNote, type ChainAsset, type PriceDay } from "@/lib/explorer-discovery";
import { compact } from "@/lib/stellar-model";
import { cexPriceLabel, type CexCandle } from "@/lib/cex-prices";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useHistoryScope } from "@/hooks/use-history-scope";
import { controlledHistoryRead } from "@/lib/history-control";
import { loadPriceHistory, PRICE_RANGES, WEEK, type PriceRange } from "@/lib/asset-price-history";
import { AssetPriceWidget } from "@/widgets/stellar/asset-price";
import { AssetPriceCoverageWidget } from "@/widgets/stellar/asset-price-coverage";
import { AssetPriceExtremeWidget } from "@/widgets/stellar/asset-price-extreme";
import { AssetPriceRangeWidget } from "@/widgets/stellar/asset-price-range";
import { AssetSupplyWidget } from "@/widgets/stellar/asset-supply";
import { AssetXlmChartWidget } from "@/widgets/stellar/asset-xlm-chart";
import { priceFormat } from "@/widgets/stellar/asset-xlm-price";
import type { TrendPoint } from "@/widgets/stellar/_assets-parts";
import { ChangePill } from "@/widgets/stellar/_parts";
import { CEX_RANGES, cexUtc, useCexPriceChart } from "./cex-price-chart";

/**
 * An issued asset's DEX reference prices for a chosen range. 7D and 30D use
 * the network's daily VWAP; longer ranges read DEX trade aggregations back to
 * the asset's first trade (weekly for All). The chart, the readings beside it
 * and the history table all read this one state.
 */
export function useAssetPrice({ asset, records, loading, error, retry }: { asset: string; records: PriceDay[]; loading: boolean; error?: string; retry: () => void }) {
  const [period, setPeriod] = useState<PriceRange>("30");
  const long = period !== "7" && period !== "30";
  const historyKey = long ? `price-history:${asset}:${period}` : null;
  const readHistory = useHistoryScope(historyKey);
  const historyLoader = useCallback(
    (fresh: boolean) => readHistory(control => loadPriceHistory(
      asset, period, Date.now(), controlledHistoryRead(control, path => cachedRead(path, fresh)),
    )),
    [asset, period, readHistory],
  );
  const longRead = useExplorerQuery(historyKey, historyLoader, { refreshInterval: 300000 });
  const raw = long ? (longRead.data?.points ?? []) : assetPriceWindow(asset, records, Number(period));
  // A price bridged through XLM keeps that mark in every range, so the chart and each row can say so.
  const points: PricePoint[] = raw.map((point) => ({ label: point.date, value: point.value, provisional: point.provisional, viaXlm: point.viaXlm }));
  return {
    period,
    setPeriod,
    long,
    weekly: long && longRead.data?.resolution === WEEK,
    routeNote: priceRouteNote(points),
    incomplete: long && longRead.data?.complete === false,
    points,
    loading: long ? longRead.loading : loading,
    error: long ? longRead.error : error,
    retry: long ? longRead.retry : retry,
  };
}
export type AssetPrice = ReturnType<typeof useAssetPrice>;
type PricePoint = TrendPoint & { viaXlm?: boolean };

const rangeLabel = (period: PriceRange) => (period === "all" ? "All history" : (PRICE_RANGES.find((range) => range.value === period)?.label ?? period));

/** The price board's cells for an issued asset: the chart, and with `reading` the period's high, low, range and coverage around it. */
export function AssetPriceCells({ code, price, reading = false, historyHref, start = 0 }: { code: string; price: AssetPrice; reading?: boolean; historyHref?: string; start?: number }) {
  const { points, weekly, loading } = price;
  const observed = points.filter((point) => point.value !== null);
  const values = observed.map((point) => point.value!);
  const period = `${rangeLabel(price.period)} · ${weekly ? "weekly" : "daily"}`;
  const unit = weekly ? "weeks" : "days";
  return (
    <>
      <AssetPriceWidget
        index={start}
        code={code}
        period={price.period}
        ranges={PRICE_RANGES}
        onPeriod={(value) => price.setPeriod(value as PriceRange)}
        points={points}
        weekly={weekly}
        connect={price.long}
        routeNote={price.routeNote}
        incomplete={price.incomplete}
        loading={loading}
        error={price.error}
        retry={price.retry}
        historyHref={historyHref}
      />
      {reading && (
        <>
          <AssetPriceExtremeWidget index={start + 1} kind="high" points={points} period={period} unit="USDC" format={priceFormat} when={(label) => formatUtcDay(label, true)} loading={loading} />
          <AssetPriceExtremeWidget index={start + 2} kind="low" points={points} period={period} unit="USDC" format={priceFormat} when={(label) => formatUtcDay(label, true)} loading={loading} />
          <AssetPriceRangeWidget
            index={start + 3}
            low={values.length ? Math.min(...values) : null}
            high={values.length ? Math.max(...values) : null}
            last={values.at(-1) ?? null}
            period={period}
            label={(value) => formatPrice(value)}
            loading={loading}
          />
          <AssetPriceCoverageWidget
            index={start + 4}
            observed={observed.length}
            total={points.length}
            cells={points.map((point) => point.value !== null)}
            unit={unit}
            period={period}
            note={observed.length === points.length ? `Every ${weekly ? "week" : "day"} has a quote` : `${points.length - observed.length} ${unit} without a quote`}
            loading={loading}
          />
        </>
      )}
    </>
  );
}

/** The exact values behind the chart: one row per day or week, newest first; a missing quote stays missing. */
export function AssetPriceHistory({ price }: { price: AssetPrice }) {
  const { points, weekly, period } = price;
  const today = new Date().toISOString().slice(0, 10);
  // Each observation against the one before it; a gap is skipped, never treated as a price.
  const moves = new Map<string, number>();
  let before: number | null = null;
  for (const point of points) {
    if (point.value === null) continue;
    if (before !== null && before > 0) moves.set(point.label, (point.value / before - 1) * 100);
    before = point.value;
  }
  const observed = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  const floor = observed.length ? Math.min(...observed) : 0,
    reach = observed.length ? Math.max(...observed) - floor : 0;
  return (
    <Card size="sm" role="region" aria-label="Price history">
      <CardHeader>
        <CardTitle>{weekly ? "Weekly" : "Daily"} price history</CardTitle>
        <CardDescription>{period === "all" ? "Full history since the first trade" : `Selected ${period}-day window`} · missing quotes stay unavailable.</CardDescription>
      </CardHeader>
      <CardContent>
        {points.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{weekly ? "Week of · UTC" : "Date · UTC"}</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden w-[28%] md:table-cell">
                  <span title="Where the price sits between the period's low and high">In the period&apos;s range</span>
                </TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  <span title={`Change on the previous observed ${weekly ? "week" : "day"}`}>Change</span>
                </TableHead>
                <TableHead className="text-right">Price · USDC</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...points].reverse().map((point) => {
                const partial = point.provisional || point.label === today;
                return (
                  <TableRow key={point.label}>
                    <TableCell className="tabular-nums">{formatUtcDay(point.label, true)}</TableCell>
                    <TableCell>
                      <span className={cn("inline-flex items-center gap-1.5 text-xs", point.value === null ? "text-tertiary" : "text-secondary")}>
                        <span aria-hidden className={cn("size-1.5 rounded-full", point.value === null ? "bg-fill" : partial ? "bg-ios-yellow" : "bg-ios-green")} />
                        <span className="max-[359px]:sr-only">
                          {point.value === null ? "No quote" : partial ? (weekly ? "Week in progress" : "Day in progress") : "Observed"}
                          {point.value !== null && point.viaXlm && " · via XLM"}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {point.value !== null && (
                        <span aria-hidden className="relative block h-1.5 w-full max-w-64 rounded-full bg-fill-tertiary">
                          <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ios-blue" style={{ left: `${reach > 0 ? ((point.value - floor) / reach) * 100 : 50}%` }} />
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right sm:table-cell">
                      <ChangePill value={moves.get(point.label)} unavailable={point.value === null ? "No quote for this period" : "No earlier observation to compare with"} />
                    </TableCell>
                    <TableCell className={cn("text-right font-mono tabular-nums", point.value === null ? "text-tertiary" : "text-heading")}>{formatPrice(point.value)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <p className="py-6 text-center text-sm text-tertiary">{price.loading ? "Loading reference prices…" : price.error ? "Price history is unavailable." : "No price observations in this period."}</p>
        )}
      </CardContent>
    </Card>
  );
}

/** At most `limit` points from a candle series: each bucket keeps its most extreme candle, so highs and lows survive. */
function sampleCandles(records: CexCandle[], key: "high" | "low", limit = 96): TrendPoint[] {
  const size = Math.max(1, Math.ceil(records.length / limit));
  const points: TrendPoint[] = [];
  for (let i = 0; i < records.length; i += size) {
    let pick = records[i];
    for (const candle of records.slice(i + 1, i + size)) if (key === "high" ? candle.high > pick.high : candle.low < pick.low) pick = candle;
    points.push({ label: pick.timestamp, value: pick[key] });
  }
  return points;
}

/** XLM's price board: the candle chart and the reading of the range it shows, from the same candles. */
export function AssetXlmCells({ historyHref, start = 0 }: { historyHref?: string; start?: number }) {
  const chart = useCexPriceChart(false);
  const { records, quote, history, spot } = chart;
  const loading = history.loading;
  const period = `${CEX_RANGES.find(([value]) => value === chart.range)?.[1] ?? chart.range} · ${chart.interval} candles`;
  const low = records.length ? Math.min(...records.map((candle) => candle.low)) : null,
    high = records.length ? Math.max(...records.map((candle) => candle.high)) : null;
  const format = () => ({ minimumFractionDigits: quote === "BTC" ? 8 : 5, maximumFractionDigits: quote === "BTC" ? 8 : 5 });
  const total = records.length + chart.missingIntervals;
  return (
    <>
      <AssetXlmChartWidget index={start} chart={chart} historyHref={historyHref} />
      <AssetPriceExtremeWidget index={start + 1} kind="high" points={sampleCandles(records, "high")} period={period} unit={quote} format={format} when={cexUtc} loading={loading} />
      <AssetPriceExtremeWidget index={start + 2} kind="low" points={sampleCandles(records, "low")} period={period} unit={quote} format={format} when={cexUtc} loading={loading} />
      <AssetPriceRangeWidget index={start + 3} low={low} high={high} last={spot?.price ?? records.at(-1)?.close ?? null} period={period} label={(value) => cexPriceLabel(value, quote)} loading={loading} />
      <AssetPriceCoverageWidget
        index={start + 4}
        observed={records.length}
        total={total}
        unit="candles"
        period={period}
        note={chart.missingIntervals ? `${chart.missingIntervals.toLocaleString("en-US")} intervals missing` : "No interval is missing"}
        loading={loading}
      />
    </>
  );
}

/** Where an issued asset's observed supply sits, as the supply widget's rows. */
export function AssetSupplyDistribution({ asset, code, index, className }: { asset: ChainAsset; code: string; index?: number; className?: string }) {
  const supply = directoryObservedSupply(asset);
  return (
    <AssetSupplyWidget
      index={index}
      className={className}
      code={code}
      supply={supply ? compact(Number(supply)) : "—"}
      complete={asset.coverage?.complete === true}
      locations={assetDistribution(asset).map((row) => ({ label: row.label, amount: exactAssetAmount(row.value), share: row.share }))}
    />
  );
}
