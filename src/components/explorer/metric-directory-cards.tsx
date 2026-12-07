"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { type Collection, type Metric } from "@/lib/explorer-discovery";
import { type Statistic, compact } from "@/lib/stellar-model";
import { directoryDayChange, directoryScalarFields, metricDirectoryPreview, type DirectoryPreview } from "@/lib/metric-directory";
import { analyticsMetricTitle, researchMetric } from "@/lib/analytics-research";
import { QueryError } from "./discovery-ui";
import { useAnalyticsAggregate } from "@/hooks/use-analytics-aggregate";
import { parseRange } from "@/lib/analytics-model";
import { formatHistoryBytes, hasTransactions, historySizeView, orderTransactionTypes, type AnalyticsAggregate } from "@/lib/analytics-aggregates";
import { entranceDelay, Spark } from "@/widgets/stellar/_parts";
import { MiniBars, heatColor, heatSteps } from "@/widgets/stellar/_analytics-parts";
import { AnalyticsMetricWidget } from "@/widgets/stellar/analytics-metric";
import { AnalyticsAggregateWidget } from "@/widgets/stellar/analytics-aggregate";

/** Sets `visible` once the element nears the viewport, so history is read only for widgets a reader can reach. */
function useNearViewport() {
  const container = useRef<HTMLDivElement>(null), [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "240px" });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  return { container, visible };
}

function MetricPreviewWidget({ index, metric, preview, loading = false, error, retry, container }: {
  index: number; metric: Metric; preview?: DirectoryPreview; loading?: boolean; error?: string; retry?: () => void; container?: React.Ref<HTMLDivElement>;
}) {
  const latest = preview?.latest ?? null;
  return <AnalyticsMetricWidget index={index} id={metric.id} category={metric.category} title={analyticsMetricTitle(metric)} unit={metric.unit} container={container}
    href={`/analytics/${metric.category}/${metric.metric}${preview?.series ? "?" + new URLSearchParams({ series: preview.series.identity }) : ""}`}
    state={loading ? "loading" : error ? latest ? "stale" : "error" : latest ? "ready" : "unavailable"}
    latest={latest} change={directoryDayChange(preview)} values={preview?.points.map(point => point.value) ?? []} series={preview?.series} loading={loading}
    error={error && retry && !latest ? <QueryError error={error} retry={retry} /> : undefined} />;
}

function ScalarMetricWidget({ index, metric, rows, anchor, loading, error, retry }: { index: number; metric: Metric; rows: Statistic[]; anchor: string | null; loading: boolean; error?: string; retry: () => void }) {
  const preview = useMemo(() => anchor ? metricDirectoryPreview(metric, rows, anchor, "category") : undefined, [metric, rows, anchor]);
  return <MetricPreviewWidget index={index} metric={metric} preview={preview} loading={!anchor || loading} error={error} retry={retry} />;
}

function BreakdownMetricWidget({ index, metric, anchor }: { index: number; metric: Metric; anchor: string | null }) {
  const { container, visible } = useNearViewport();
  const query = new URLSearchParams({ limit: "30", order: "desc", granularity: "1d", before: anchor ?? "" });
  const read = useExplorerRead<Collection<Statistic>>(anchor && visible ? `/statistics/${metric.category}/${metric.metric}?${query}` : null);
  const preview = useMemo(() => anchor && read.data ? metricDirectoryPreview(metric, read.data._embedded.records, anchor, "metric") : undefined, [metric, read.data, anchor]);
  return <MetricPreviewWidget index={index} metric={metric} preview={preview} container={container} loading={!anchor || !visible || read.loading || (read.refreshing && !read.data)} error={read.error} retry={read.retry} />;
}

/** One category's daily metrics as board widgets. The category settles on one read; breakdown history loads near the viewport. */
export const MetricCategoryCards = memo(function MetricCategoryCards({ definitions, metrics, anchor, offset = 0 }: { definitions: Metric[]; metrics: Metric[]; anchor: string | null; /** Where this category's widgets start in the board's entrance order. */ offset?: number }) {
  const fields = directoryScalarFields(definitions), category = definitions[0]?.category;
  const query = new URLSearchParams({ limit: "30", order: "desc", granularity: "1d", before: anchor ?? "", fields });
  const read = useExplorerRead<Collection<Statistic>>(anchor && fields && category ? `/statistics/${category}?${query}` : null);
  return <>{metrics.map((metric, index) => metric.dimensions.length
    ? <BreakdownMetricWidget key={metric.id} index={Math.min(offset + index, 8)} metric={metric} anchor={anchor} />
    : <ScalarMetricWidget key={metric.id} index={Math.min(offset + index, 8)} metric={metric} rows={read.data?._embedded.records ?? []} anchor={anchor} loading={read.loading || (read.refreshing && !read.data)} error={read.error} retry={read.retry} />)}</>;
});

/** A research metric as a medium board widget with a miniature of its own chart. */
export function AggregateMetricCard({ metric, anchor, index = 0 }: { metric: Metric; anchor: string | null; index?: number }) {
  const { container, visible } = useNearViewport();
  const range = parseRange(new URLSearchParams("range=30d"), anchor ?? "2026-01-01");
  const definition = researchMetric(metric.id);
  const read = useAnalyticsAggregate(definition?.sourceId ?? metric.id, range, definition?.taxonomy ?? "operations", !!anchor && visible);
  const data = read.data, loading = !anchor || !visible || read.loading;
  const growthPreview = data?.kind === "size" && historySizeView(data) === "added";
  const available = data?.complete || (data?.kind === "size" && data.growthComplete);
  const value = data?.kind === "hours" ? data.summary.mean_per_hour : data?.kind === "size" ? growthPreview ? data.summary.added_bytes : data.summary.end_cumulative_bytes : data?.summary.transaction_count;
  const label = data?.kind === "size" ? formatHistoryBytes(value) : value == null ? "—" : compact(Number(value));
  const caption = !data ? read.error ? "Preview unavailable" : "No complete observations in the last 30 days" : (data.kind === "hours" ? "Average operations per hour" : data.kind === "size" ? growthPreview ? "Added in 30 days" : "History at period end" : "Transactions in 30 days") + (!available ? " · incomplete history" : growthPreview ? " · total unavailable" : "");
  return <AnalyticsAggregateWidget index={index} id={metric.id} category={metric.category} title={analyticsMetricTitle(metric)} href={`/analytics/${metric.category}/${metric.metric}`} container={container}
    state={loading ? "loading" : read.error ? data ? "stale" : "error" : available ? "ready" : data ? "partial" : "unavailable"}
    value={label} exact={value} caption={caption} loading={loading}
    error={read.error && !data ? <QueryError error={read.error} retry={read.retry} /> : undefined}>
    {data && <AggregateMiniChart data={data} index={index} />}
  </AnalyticsAggregateWidget>;
}

/** A research metric's own chart at widget scale. */
function AggregateMiniChart({ data, index }: { data: AnalyticsAggregate; index: number }) {
  const typeSeries = useMemo(() => data.kind === "types" ? orderTransactionTypes(data).filter(hasTransactions).slice(0, 6) : [], [data]);
  if (data.kind === "hours") {
    const shades = heatSteps(data.cells.map(cell => cell.mean_count_per_hour === null ? null : Number(cell.mean_count_per_hour)));
    return <svg viewBox="0 0 240 70" preserveAspectRatio="none" className="absolute inset-0 size-full" role="img" aria-label="Average operations by weekday and UTC hour">
      {data.cells.map((cell, at) => <motion.rect key={cell.weekday + ":" + cell.hour} x={cell.hour * 10} y={(cell.weekday - 1) * 10} width="8.5" height="8.5" rx="2"
        fill={shades[at] === null ? "var(--ant-color-fill-secondary)" : heatColor(shades[at]!)}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: entranceDelay(index) + (cell.hour + cell.weekday) * 0.012, duration: 0.25 }} />)}
    </svg>;
  }
  if (data.kind === "fees") return <div className="absolute inset-0 flex flex-col justify-end" role="img" aria-label="Transactions in seven charged fee ranges">
    <MiniBars className="h-full gap-1" index={index} values={data.intervals.map(band => band.count === null ? null : Number(band.count))} tint="var(--ios-pink)" />
  </div>;
  if (data.kind === "size") {
    const field = historySizeView(data) === "added" ? "added_bytes" : "cumulative_bytes";
    return <div className="absolute inset-0 flex flex-col justify-end overflow-hidden rounded-xl" role="img" aria-label={`${field === "added_bytes" ? "Added" : "Cumulative"} ledger-history bytes over 30 completed UTC days`}>
      <Spark className="!m-0" values={data.points.map(point => point[field] === null ? null : Number(point[field]))} tint="var(--ios-yellow)" index={index} height={84} live={false} />
    </div>;
  }
  // Types: each day's transactions split among the leading types.
  const points = data.points.slice(-30);
  const top = Math.max(0, ...points.map(point => Number(point.transaction_count ?? 0))) || 1;
  const colors = ["var(--ios-blue)", "var(--ios-green)", "var(--ios-orange)", "var(--ios-pink)", "var(--ios-teal)", "var(--ios-yellow)"];
  return <div className="absolute inset-0 flex items-end gap-[2px]" role="img" aria-label="Daily transaction counts by type over 30 completed UTC days">
    {points.map((point, at) => <motion.span key={point.start} className="flex min-w-0 flex-1 origin-bottom flex-col-reverse overflow-hidden rounded-[2px]"
      style={{ height: point.transaction_count === null ? "6%" : `${Math.max(6, (Number(point.transaction_count) / top) * 100)}%`, background: "var(--ant-color-fill-secondary)" }}
      initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: entranceDelay(index) + at * 0.01, type: "spring", stiffness: 260, damping: 26 }}>
      {point.transaction_count !== null && typeSeries.map((type, order) => {
        const count = point.by_type.find(row => row.id === type.id)?.count;
        return count == null ? null : <span key={type.id} style={{ flexGrow: Number(count), flexBasis: 0, background: colors[order] }} />;
      })}
      {/* What the leading types leave over stays neutral, so a bar never overstates them. */}
      {point.transaction_count !== null && <span style={{ flexGrow: Math.max(0, Number(point.transaction_count) - typeSeries.reduce((sum, type) => sum + Number(point.by_type.find(row => row.id === type.id)?.count ?? 0), 0)), flexBasis: 0 }} />}
    </motion.span>)}
  </div>;
}
