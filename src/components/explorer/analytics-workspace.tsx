"use client";

import { memo, useCallback, useMemo, useEffect, useId } from "react";
import { CexPriceChart } from "./cex-price-chart";
import { SectionTabs } from "./section-tabs";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChartNoAxesColumn, X } from "lucide-react";
import {
  Area,
  Bar,
  ComposedChart,
  Line,
  ReferenceLine,
  ReferenceDot,
  Cell,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { RecordEmpty } from "@/components/explorer/record-feed";
import {
  cachedRead,
  useExplorerQuery,
  useExplorerRead,
} from "@/hooks/use-explorer-query";
import { useHistoryScope } from "@/hooks/use-history-scope";
import { controlledHistoryRead } from "@/lib/history-control";
import {
  aggregationLabel,
  analyticsDailySeries,
  loadAnalyticsHistory,
  analyticsAnchor,
  compareObservations,
  groupObservations,
  metricAggregation,
  parseRange,
  type AnalyticsRange,
  type Observation,
} from "@/lib/analytics-model";
import {
  type Collection,
  type Metric,
  metricTitle,
} from "@/lib/explorer-discovery";
import { compact } from "@/lib/stellar-model";
import { useStellar } from "./stellar-provider";
import { PageTitle, QueryError } from "./discovery-ui";
import { CopyButton } from "./entity-controls";
import { ListToolbar, ViewMenu } from "./list-toolbar";
import {
  AnalyticsMetricBrowser,
  MobileAnalyticsMetricBrowser,
} from "./analytics-metric-browser";
import {
  AnalyticsRangeControls,
  AnalyticsChartControls,
  type AnalyticsChartView,
} from "./analytics-controls";
import { AnalyticsAggregateMetric } from "./analytics-aggregate-metric";
import { AnalyticsPeriodBreakdown } from "./analytics-period-breakdown";
import {
  analyticsPeriodHighlights,
  analyticsPeriodRows,
  findAnalyticsPeriod,
  type AnalyticsPeriod,
} from "@/lib/analytics-breakdown";

import { analyticsMetricId, analyticsMetrics, researchMetric } from "@/lib/analytics-research";
import {
  analyticsSeriesModel,
  isChartableMetric,
  removedMetricReason,
} from "@/lib/analytics-series";
import { AnalyticsSeriesPicker } from "./analytics-series-picker";
import { chartPeriodAnnotations } from "@/lib/chart-periods";
import {
  PartialPeriodBadge,
  PartialPeriodMarkers,
  PartialPeriodNotice,
  PartialPeriodPattern,
} from "./chart-period-annotations";
import { Widget } from "@/motion/widget";
import { Placeholder, StatusPill } from "@/widgets/stellar/_parts";
import { MetricNumber, categoryChip, shortDay } from "@/widgets/stellar/_analytics-parts";
import { AnalyticsChartWidget, ChartHero, LegendKey } from "@/widgets/stellar/analytics-chart";
import { AnalyticsTotalWidget } from "@/widgets/stellar/analytics-total";
import { AnalyticsPreviousWidget } from "@/widgets/stellar/analytics-previous";
import { AnalyticsChangeWidget } from "@/widgets/stellar/analytics-change";
import { AnalyticsCoverageWidget } from "@/widgets/stellar/analytics-coverage";
import { AnalyticsCalendarWidget } from "@/widgets/stellar/analytics-calendar";
import { AnalyticsHighlightWidget } from "@/widgets/stellar/analytics-highlight";
import { AnalyticsMoveWidget } from "@/widgets/stellar/analytics-move";

const sections = {
  activity: { default: "payments/direct" },
  performance: { default: "fees/p50" },
  assets: { default: "markets/trades" },
  applications: { default: "contracts/events" },
};
const definitions: Record<string, string> = {
  "payments/direct":
    "Direct payment operations recorded in each UTC day. One transaction may contain multiple operations.",
  "accounts/active":
    "Distinct active account addresses within each UTC day. The period summary is the mean daily count, not unique people or unique accounts across the full period.",
  "fees/p50":
    "The median charged fee observation for each UTC day, in stroops. The summary is a mean of daily medians, not the median of all period fees.",
  "contracts/events":
    "Events emitted by observed Soroban invocations per UTC day.",
  "markets/trades":
    "Observed Stellar DEX trade records per UTC day. This measures trades, not transactions or fiat volume.",
  "network/activity-hours":
    "Average activity per covered UTC hour, so weekdays with more occurrences stay comparable. Hours are shaded by rank; empty cells have no complete observations.",
  "fees/distribution":
    "Final charged fees of every transaction, failed results included. Each band includes fees above the preceding upper bound; fee-bump transactions count once.",
  "ledgers/history-size":
    "Canonical, uncompressed LedgerCloseMeta XDR in decimal bytes. Database indexes, replicas and compressed archives are excluded.",
  "transactions/types":
    "One operation family per transaction, failed results included. Transactions mixing families appear once under Mixed operations; fee-bump wrappers are not additional transactions.",
  "transactions/operation-types":
    "One exact Stellar operation type per transaction, failed results included. Transactions combining different operation codes appear once under Mixed operations.",
};
const labelValue = (n: number | null, unit: string) =>
  n === null
    ? "Unavailable"
    : unit === "ratio"
      ? `${(n * 100).toFixed(2)}%`
      : compact(n);
const VIEWS = [
  { value: "network", label: "Network analytics", href: "/analytics" },
  { value: "prices", label: "XLM price", href: "/analytics?section=prices" },
];
/** The selected period in the title's accent. */
const periodWords = (range: AnalyticsRange) =>
  range.preset === "all" ? "across all history" : range.days === 1 ? "over one day" : `over ${range.days.toLocaleString("en-US")} days`;
const periodLabel = (period: Pick<AnalyticsPeriod, "from" | "to">) =>
  period.from === period.to ? shortDay(period.from, true) : `${shortDay(period.from)} – ${shortDay(period.to, true)}`;

export function AnalyticsWorkspace({
  fixed,
}: {
  fixed?: { category: string; metric: string };
}) {
  const params = useSearchParams();
  const { now } = useStellar();
  const anchor = analyticsAnchor(now);
  const prices = !fixed && params.get("section") === "prices";
  if (prices)
    return (
      <div className="explorer-page">
        <PageTitle eyebrow="Analytics" accent="on exchanges" description="Observed XLM prices as OHLC candles, by quote currency, range and interval. Periods without observations stay empty.">
          XLM price history
        </PageTitle>
        <SectionTabs label="Analytics views" value="prices" items={VIEWS} />
        <CexPriceChart syncUrl />
      </div>
    );
  if (!anchor)
    return (
      <div className="explorer-page">
        <PageTitle eyebrow="Analytics" accent="day by day">Network analytics</PageTitle>
        <SectionTabs label="Analytics views" value="network" items={VIEWS} />
        <AnalyticsWorkspaceSkeleton />
      </div>
    );
  return (
    <div className="explorer-page" data-slot="analytics-workspace">
      <ReadyAnalyticsWorkspace fixed={fixed} anchor={anchor} />
    </div>
  );
}

/** Reserves the board until the network clock sets the UTC anchor. */
function AnalyticsWorkspaceSkeleton() {
  return (
    <div className="shelf-grid" role="status" aria-label="Loading analytics">
      <div className="bento" aria-hidden="true">
        <Widget size="xlarge" index={0} className="@max-[831px]:row-span-3">
          <Placeholder className="size-full rounded-xl" />
        </Widget>
        <Widget size="large" index={1} className="hidden lg:block">
          <Placeholder className="size-full rounded-xl" />
        </Widget>
        {Array.from({ length: 4 }, (_, index) => (
          <Widget key={index} size="small" index={index + 2}>
            <Placeholder className="size-full rounded-xl" />
          </Widget>
        ))}
      </div>
    </div>
  );
}

const ReadyAnalyticsWorkspace = memo(function ReadyAnalyticsWorkspace({
  fixed,
  anchor,
}: {
  fixed?: { category: string; metric: string };
  anchor: string;
}) {
  const params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const sectionKey = params.get("section") ?? "activity",
    section =
      sections[sectionKey as keyof typeof sections] ?? sections.activity;
  const rangeParams = new URLSearchParams(params);
  if (
    !rangeParams.has("granularity") &&
    ["1d", "1w", "1mo"].includes(params.get("research_interval") ?? "")
  )
    rangeParams.set("granularity", params.get("research_interval")!);
  const range = parseRange(rangeParams, anchor);
  const previous = range.preset !== "all" && params.get("compare") !== "0";
  const historyFrom = previous ? range.previousFrom : range.from;
  const requestedMetric = fixed
    ? `${fixed.category}/${fixed.metric}`
    : (params.get("metric") ?? section.default);
  const metricId = analyticsMetricId(requestedMetric, params.get("taxonomy"));
  const [category, key] = /^[a-z]+\/[a-z0-9-]+$/.test(metricId)
    ? metricId.split("/")
    : section.default.split("/");
  const research = researchMetric(`${category}/${key}`);
  const catalog = useExplorerRead<Collection<Metric>>("/statistics"),
    definition = catalog.data?._embedded.records.find(
      (m) => m.category === category && m.metric === key,
    );
  const unsupported =
    removedMetricReason(`${category}/${key}`) ??
    (definition && !research && !isChartableMetric(definition)
      ? "This metric does not have a supported analytical chart."
      : null);
  const historyKey =
    research || unsupported
      ? null
      : `analytics:${category}/${key}:${historyFrom}:${range.to}`;
  const readHistory = useHistoryScope(historyKey);
  const loadHistory = useCallback(
    (fresh: boolean) => readHistory(control =>
      loadAnalyticsHistory(
        `${category}/${key}`,
        range.to,
        historyFrom,
        controlledHistoryRead(control, path => cachedRead<Collection<Observation>>(path, fresh)),
      ),
    ),
    [category, key, range.to, historyFrom, readHistory],
  );
  const read = useExplorerQuery(historyKey, loadHistory, { refreshInterval: range.preset === "all" ? 0 : 60000 });
  const isDimensional =
    !!definition?.dimensions.length && !research && !unsupported;
  const requestedSeries = params.get("series");
  const seriesModel = useMemo(
    () =>
      isDimensional && definition
        ? analyticsSeriesModel(
            definition,
            read.data?._embedded.records ?? [],
            { from: range.from, to: range.to, days: range.days },
            requestedSeries,
          )
        : null,
    [
      isDimensional,
      definition,
      read.data,
      range.from,
      range.to,
      range.days,
      requestedSeries,
    ],
  );
  const rows = seriesModel?.rows ?? read.data?._embedded.records ?? [],
    mode =
      seriesModel?.aggregation ??
      metricAggregation(
        category,
        definition?.key ?? key.replaceAll("-", "_"),
        definition?.unit ?? "",
      );
  const comparison = compareObservations(rows, range, mode),
    unit = seriesModel?.unit ?? definition?.unit ?? "observations",
    title =
      research?.title ??
      (definition ? metricTitle(definition) : key.replaceAll("-", " "));
  useEffect(() => { document.title = `${title} — StellarChain`; }, [title]);
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    if (
      Object.keys(changes).some((key) =>
        [
          "day",
          "granularity",
          "chart",
          "range",
          "from",
          "to",
          "series",
        ].includes(key),
      )
    )
      next.delete("detail_page");
    Object.entries(changes).forEach(([k, v]) =>
      v === null ? next.delete(k) : next.set(k, v),
    );
    window.history.replaceState(null, "", `${pathname}?${next}`);
  };
  const selectedSeriesId = seriesModel?.selected?.id;
  useEffect(() => {
    if (selectedSeriesId && !params.has("series")) {
      const next = new URLSearchParams(params);
      next.set("series", selectedSeriesId);
      window.history.replaceState(null, "", `${pathname}?${next}`);
    }
  }, [selectedSeriesId, params, pathname]);
  const daily = research ? [] : analyticsDailySeries(rows, range);
  const chart = groupObservations(daily, range.granularity, mode);
  const selectedRows = rows
    .filter(
      (r) =>
        r.timestamp.slice(0, 10) >= range.from &&
        r.timestamp.slice(0, 10) <= range.to,
    )
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const chartParam = params.get("chart");
  // The day-by-day heat view is the calendar widget, so an old `chart=heatmap` link opens the area chart beside it.
  const chartView: AnalyticsChartView =
    chartParam === "line" || chartParam === "bars" ? chartParam : "area";
  const granularity = range.granularity;
  const interval = granularity === "1w" ? "Weekly" : "Monthly";
  const periodName = granularity === "1d" ? "day" : granularity === "1w" ? "week" : "month";
  const displayCalculation =
    granularity === "1d"
      ? "Daily values"
      : mode === "sum"
        ? `${interval} totals`
        : mode === "mean"
          ? `${interval} averages of daily values`
          : `Last daily value in each ${periodName}`;
  const periods = analyticsPeriodRows(daily, range, mode, granularity);
  const partialPeriods = chartPeriodAnnotations(periods, granularity, anchor);
  const partialTail = partialPeriods.at(-1);
  const partialFill = useId().replaceAll(":", "") + "-partial";
  const focusedPoint = findAnalyticsPeriod(periods, params.get("day"));
  const selectMetric = (id: string) => {
    const [nextCategory, nextMetric] = id.split("/");
    const next = new URLSearchParams(window.location.search);
    next.set("metric", id);
    next.set(
      "section",
      ["assets", "markets"].includes(nextCategory)
        ? "assets"
        : ["fees", "ledgers"].includes(nextCategory)
          ? "performance"
          : nextCategory === "contracts"
            ? "applications"
            : "activity",
    );
    next.delete("day");
    next.delete("detail_page");
    next.delete("series");
    next.delete("taxonomy");
    if (id !== metricId) next.delete("types");
    if (fixed)
      router.push(`/analytics/${nextCategory}/${nextMetric}?${next}`, {
        scroll: false,
      });
    else window.history.replaceState(null, "", `${pathname}?${next}`);
  };
  const browserProps = {
    metrics: analyticsMetrics(catalog.data?._embedded.records ?? []),
    selected: `${category}/${key}`,
    onSelect: selectMetric,
    loading: catalog.loading,
    error: catalog.error,
    onRetry: catalog.retry,
  };
  const completeDays =
    seriesModel?.coveredDays ??
    new Set(
      selectedRows
        .filter(
          (row) =>
            row.complete !== false &&
            row.value != null &&
            Number.isFinite(Number(row.value)),
        )
        .map((row) => row.timestamp.slice(0, 10)),
    ).size;
  const chip = categoryChip(category);
  const navigator = <AnalyticsMetricBrowser index={1} {...browserProps} />;
  const note = seriesModel
    ? `${seriesModel.note} Missing observations remain gaps.`
    : (definitions[`${category}/${key}`] ??
      `${aggregationLabel(mode)} across completed UTC days. Weekly and monthly views use the same calculation; missing days are never filled with zero.`);
  const header = (
    <>
      <PageTitle eyebrow="Network analytics" accent={unsupported ? undefined : periodWords(range)} description={unsupported ? undefined : note}>
        {title}
      </PageTitle>
      {/* The tab row sits above the board here: it switches what the board shows. */}
      <SectionTabs label="Analytics views" value="network" items={VIEWS}>
        <ListToolbar>
          <MobileAnalyticsMetricBrowser {...browserProps} />
          <CopyButton label="Share analytical view" iconOnly className="size-8" />
          <ViewMenu saveTitle={`${title} · ${range.preset}`} />
        </ListToolbar>
      </SectionTabs>
    </>
  );
  if (unsupported)
    return (
      <>
        {header}
        <div className="shelf-grid">
          <div className="bento">
            <AnalyticsChartWidget index={0} icon={chip.icon} tint={chip.tint} title={title} subtitle="Not charted in analytics">
              <RecordEmpty
                title="This metric is not available in analytics"
                description={unsupported}
                icon={<ChartNoAxesColumn />}
                className="absolute inset-0 min-h-0 py-4"
                action={
                  <Button variant="outline" size="sm" asChild>
                    <Link href={removedMetricReason(`${category}/${key}`) ? "/assets" : "/analytics/metrics"}>
                      {removedMetricReason(`${category}/${key}`) ? "Explore asset pages" : "Explore network metrics"}
                    </Link>
                  </Button>
                }
              />
            </AnalyticsChartWidget>
            {navigator}
          </div>
        </div>
      </>
    );
  if (research)
    return (
      <>
        {header}
        <AnalyticsAggregateMetric key={research.id} id={research.id} range={range} anchor={anchor} update={update} navigator={navigator} />
      </>
    );

  const loading = read.loading;
  const highlights = analyticsPeriodHighlights(periods);
  const values = periods.map((period) => period.value);
  const observed = highlights.completePeriods < periods.length ? " observed" : "";
  const when = (period?: AnalyticsPeriod | null) =>
    !period
      ? "No complete observation"
      : granularity === "1mo" && !period.partial
        ? new Date(period.from).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
        : periodLabel(period);
  const exact = (value: number | null | undefined) =>
    value == null ? "No complete observation" : unit === "ratio" ? `${value * 100}%` : `${value} ${unit}`;
  const latest = periods.findLast((period) => period.value !== null);
  const shown = focusedPoint ?? latest;
  const noComparison = range.preset === "all" ? "All history has no earlier period" : !previous ? "Comparison is off" : undefined;
  const rangeDates = `${shortDay(range.from)} – ${shortDay(range.to, true)}`;
  const hasData = daily.some((day) => day.value !== null);
  return (
    <>
      {header}
      {seriesModel && (
        <AnalyticsSeriesPicker
          model={seriesModel}
          days={range.days}
          loading={loading}
          onSelect={(id) => update({ series: id, day: null })}
        />
      )}
      <QueryError error={read.error} retry={read.retry} />
      <div className="shelf-grid">
        <div className="bento">
          <AnalyticsChartWidget
            index={0}
            icon={chip.icon}
            tint={chip.tint}
            title={title}
            subtitle={`${displayCalculation} · ${unit} · UTC`}
            controls={<AnalyticsChartControls value={chartView} onChange={(view) => update({ chart: view === "area" ? null : view })} />}
            reading={
              <ChartHero
                value={loading ? <Placeholder className="h-8 w-28" /> : <MetricNumber value={shown?.value ?? null} unit={unit} />}
                unit={unit}
                role={focusedPoint ? "status" : undefined}
                data-slot={focusedPoint ? "analytics-point" : undefined}
                title={shown ? exact(shown.value) : undefined}
              >
                {loading ? (
                  "Loading the period…"
                ) : !shown ? (
                  "No complete observation in this period"
                ) : (
                  <>
                    <time dateTime={shown.from}>{periodLabel(shown)}</time>
                    {focusedPoint ? (
                      <>
                        <StatusPill tone="blue">Selected</StatusPill>
                        <Button variant="ghost" size="icon-xs" aria-label="Clear selected observation" onClick={() => update({ day: null })}>
                          <X />
                        </Button>
                      </>
                    ) : (
                      <StatusPill tone="neutral">Latest {periodName}</StatusPill>
                    )}
                    <PartialPeriodBadge coverage={partialTail} />
                  </>
                )}
              </ChartHero>
            }
            toolbar={<AnalyticsRangeControls range={range} anchor={anchor} previous={previous} update={update} />}
            legend={
              <>
                <LegendKey color="var(--ios-blue)">Selected period</LegendKey>
                {previous && <LegendKey color="var(--ios-teal)" dashed>Previous period</LegendKey>}
              </>
            }
            footer={partialTail?.calendarDays === 1 ? <PartialPeriodNotice coverage={partialTail} /> : <span className="text-tertiary">Click a point to select its {periodName}</span>}
          >
            {loading ? (
              <Placeholder className="absolute inset-0 rounded-xl" />
            ) : !hasData ? (
              <RecordEmpty
                title={seriesModel?.invalidSelection ? "Choose a valid selection" : "No observations in this range"}
                description={
                  seriesModel
                    ? `Choose another ${seriesModel.label.toLowerCase()} or date range; missing observations remain gaps.`
                    : "Try a more recent period; missing days are never filled with zero."
                }
                filtered={seriesModel?.invalidSelection}
                className="absolute inset-0 min-h-0 py-4"
                icon={seriesModel?.invalidSelection ? undefined : <ChartNoAxesColumn />}
              />
            ) : (
              <ChartContainer
                role="group"
                config={{
                  value: { label: "Selected period", color: "var(--ios-blue)" },
                  previous: { label: "Previous period (dashed)", color: "var(--ios-teal)" },
                }}
                className="absolute inset-0 aspect-auto"
                aria-label={`${title}, ${range.from} to ${range.to}. ${aggregationLabel(mode)} ${labelValue(comparison.current, unit)}. ${partialTail?.description ?? ""}`}
              >
                <ComposedChart
                  data={chart}
                  accessibilityLayer
                  onClick={(s) => {
                    if (s?.activeLabel) update({ day: String(s.activeLabel).slice(0, 10) });
                  }}
                  margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
                >
                  <defs>
                    <PartialPeriodPattern id={partialFill} />
                    <linearGradient id="analytics-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ios-blue)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--ios-blue)" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={42}
                    tickFormatter={(v) =>
                      new Date(v).toLocaleDateString("en-GB", {
                        month: "short",
                        ...(range.days > 366 ? { year: "2-digit" } : { day: "numeric" }),
                        timeZone: "UTC",
                      })
                    }
                  />
                  <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={(v) => labelValue(Number(v), unit)} />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={(_, payload) =>
                          `${title} · UTC${partialPeriods.find((period) => period.x === payload?.[0]?.payload?.date) ? " · partial period" : ""}`
                        }
                        formatter={(v, name, item) => {
                          const point = findAnalyticsPeriod(periods, String(item.payload?.date ?? ""));
                          const from = name === "value" ? point?.from : point?.previousFrom;
                          const to = name === "value" ? point?.to : point?.previousTo;
                          return (
                            <div className="flex min-w-44 justify-between gap-4">
                              <span className="flex flex-col gap-0.5">
                                <span>{name === "value" ? "Selected period" : "Previous period"}</span>
                                {from && (
                                  <span className="text-xs text-muted-foreground">
                                    {from}
                                    {to !== from && " – " + to}
                                  </span>
                                )}
                                {name === "value" && point?.partial && (
                                  <span className="max-w-60 whitespace-normal text-xs text-muted-foreground">
                                    {partialPeriods.find((period) => period.x === point.date)?.description}
                                  </span>
                                )}
                              </span>
                              <span
                                className="font-mono tabular-nums"
                                title={from && from === to ? String(rows.find((row) => row.timestamp.startsWith(from))?.value ?? "Unavailable") : undefined}
                              >
                                {labelValue(Number(v), unit)}
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  {previous && (
                    <Line dataKey="previous" stroke="var(--color-previous)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} connectNulls={false} isAnimationActive={false} />
                  )}
                  {chartView === "bars" ? (
                    <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
                      {chart.map((point) => (
                        <Cell key={point.date} fill={partialPeriods.some((period) => period.x === point.date) ? `url(#${partialFill})` : "var(--color-value)"} />
                      ))}
                    </Bar>
                  ) : chartView === "line" ? (
                    <Line dataKey="value" stroke="var(--color-value)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
                  ) : (
                    <Area dataKey="value" stroke="var(--color-value)" strokeWidth={2} fill="url(#analytics-fill)" dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
                  )}
                  <PartialPeriodMarkers periods={partialPeriods} />
                  {focusedPoint && (
                    <ReferenceLine x={focusedPoint.date} stroke="var(--ant-color-text)" strokeOpacity={0.4} strokeDasharray="3 4" data-selected-date={focusedPoint.date} />
                  )}
                  {focusedPoint?.value != null && (
                    <ReferenceDot x={focusedPoint.date} y={focusedPoint.value} r={4} fill="var(--ios-blue)" stroke="var(--widget-surface)" strokeWidth={2} />
                  )}
                </ComposedChart>
              </ChartContainer>
            )}
          </AnalyticsChartWidget>
          {navigator}
          <AnalyticsTotalWidget
            index={2}
            icon={chip.icon}
            tint="var(--ios-blue)"
            label={aggregationLabel(mode)}
            value={comparison.current}
            unit={unit}
            note={rangeDates}
            values={daily.map((day) => day.value)}
            loading={loading}
          />
          <AnalyticsPreviousWidget
            index={3}
            current={comparison.current}
            previous={comparison.previous}
            unit={unit}
            dates={`${shortDay(range.previousFrom)} – ${shortDay(range.previousTo, true)}`}
            reason={noComparison}
            loading={loading}
          />
          <AnalyticsChangeWidget
            index={4}
            change={noComparison ? null : comparison.change}
            note="Equal UTC periods"
            reason={noComparison ?? comparison.reason ?? undefined}
            loading={loading}
          />
          <AnalyticsCoverageWidget index={5} complete={completeDays} expected={range.days} loading={loading} />
          <AnalyticsCalendarWidget
            index={6}
            days={daily}
            selected={params.get("day") ?? ""}
            unit={unit}
            loading={loading}
            onDay={(day) => update({ day })}
          />
          <AnalyticsHighlightWidget
            index={7}
            kind="highest"
            label={`Highest${observed} ${periodName}`}
            value={highlights.highest?.value ?? null}
            exact={exact(highlights.highest?.value)}
            when={when(highlights.highest)}
            unit={unit}
            values={values}
            marked={highlights.highest ? periods.indexOf(highlights.highest) : undefined}
            selected={!!highlights.highest && focusedPoint?.date === highlights.highest.date}
            loading={loading}
            onSelect={highlights.highest ? () => update({ day: highlights.highest!.date }) : undefined}
          />
          <AnalyticsHighlightWidget
            index={8}
            kind="lowest"
            label={`Lowest${observed} ${periodName}`}
            value={highlights.lowest?.value ?? null}
            exact={exact(highlights.lowest?.value)}
            when={when(highlights.lowest)}
            unit={unit}
            values={values}
            marked={highlights.lowest ? periods.indexOf(highlights.lowest) : undefined}
            selected={!!highlights.lowest && focusedPoint?.date === highlights.lowest.date}
            loading={loading}
            onSelect={highlights.lowest ? () => update({ day: highlights.lowest!.date }) : undefined}
          />
          <AnalyticsMoveWidget
            index={9}
            label={`Biggest ${periodName}-to-${periodName} change`}
            change={highlights.move?.change ?? null}
            before={highlights.move ? { when: when(highlights.move.previous), value: highlights.move.previous.value } : null}
            after={highlights.move ? { when: when(highlights.move.period), value: highlights.move.period.value } : null}
            unit={unit}
            note={
              granularity !== "1d" && periods.some((period) => period.partial)
                ? `Partial ${periodName}s at the range edges are excluded.`
                : !highlights.move
                  ? `Needs two adjacent full ${periodName}s and a non-zero earlier value.`
                  : undefined
            }
            selected={!!highlights.move && focusedPoint?.date === highlights.move.period.date}
            loading={loading}
            onSelect={highlights.move ? () => update({ day: highlights.move!.period.date }) : undefined}
          />
        </div>
      </div>
      <AnalyticsPeriodBreakdown
        rows={periods}
        granularity={granularity}
        title={title}
        unit={unit}
        previous={previous}
        selected={focusedPoint?.date}
        loading={loading}
        sort={params.get("detail_sort")}
        page={params.get("detail_page")}
        onSelect={(day) => update({ day })}
        update={update}
      />
    </>
  );
});
