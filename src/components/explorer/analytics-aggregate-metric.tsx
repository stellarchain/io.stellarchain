"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis, Cell } from "recharts";
import {
  Clock20Filled,
  DataBarVertical16Regular,
  DataBarVertical20Filled,
  Dismiss16Regular,
  Filter20Filled,
  Info16Regular,
  Money20Filled,
  Receipt20Filled,
  Search16Regular,
  Storage20Filled,
  Timeline20Filled,
} from "@fluentui/react-icons";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectGroup, SelectItem } from "@/components/ui/select";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { analyticsMetricTitle, researchMetric } from "@/lib/analytics-research";
import { formatCountPercentage, formatExactCount, formatHistoryBytes, hasTransactions, historySizeView, largestTransactionType, orderTransactionTypes, toggleExactOperationType, type AnalyticsAggregate } from "@/lib/analytics-aggregates";
import { type AnalyticsRange } from "@/lib/analytics-model";
import { utcPeriodDays } from "@/lib/utc-day";
import { compact, stroopsToXlm } from "@/lib/stellar-model";
import { useAnalyticsAggregate } from "@/hooks/use-analytics-aggregate";
import { AnalyticsRangeControls } from "./analytics-controls";
import { QueryError } from "./discovery-ui";
import { chartPeriodAnnotations } from "@/lib/chart-periods";
import { PartialPeriodBadge, PartialPeriodMarkers, PartialPeriodNotice, PartialPeriodPattern } from "./chart-period-annotations";
import { Widget } from "@/motion/widget";
import { Placeholder, Spark } from "@/widgets/stellar/_parts";
import { BarRows, HeatLegend, MiniBars, SplitBar, categoryChip, heatColor, heatSteps } from "@/widgets/stellar/_analytics-parts";
import { AnalyticsChartWidget, ChartHero, LegendKey } from "@/widgets/stellar/analytics-chart";
import { AnalyticsCoverageWidget } from "@/widgets/stellar/analytics-coverage";
import { AnalyticsFigureWidget } from "@/widgets/stellar/analytics-figure";
import { AnalyticsProfileWidget } from "@/widgets/stellar/analytics-profile";
import { AnalyticsRankWidget } from "@/widgets/stellar/analytics-rank";

type Update = (changes: Record<string, string | null>) => void;
type Hours = Extract<AnalyticsAggregate, { kind: "hours" }>;
type Fees = Extract<AnalyticsAggregate, { kind: "fees" }>;
type Size = Extract<AnalyticsAggregate, { kind: "size" }>;
type Types = Extract<AnalyticsAggregate, { kind: "types" }>;
/** What every aggregate board shares: the chart widget's identity, the period controls and the metric navigator. */
interface Shell { title: string; subtitle: string; icon: ReactNode; tint: string; toolbar: ReactNode; navigator: ReactNode }
const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const formatHourlyMean = (value: string, maximumFractionDigits = 2) => {
  const amount = Number(value);
  return amount.toLocaleString("en-GB", amount > 0 && amount < .01 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits });
};
const dateLabel = (date: string, year = false) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "2-digit" } : {}), timeZone: "UTC" });
const periodLabel = (start: string, end: string) => {
  const { from, to } = utcPeriodDays(start, end);
  return from === to ? dateLabel(from, true) : `${dateLabel(from, true)} – ${dateLabel(to, true)}`;
};
const chartPeriod = (point: { start: string; end: string }, value: number | null) => ({
  date: point.start,
  ...utcPeriodDays(point.start, point.end),
  value,
});
const noData = <RecordEmpty title="No complete observations" description="Try a more recent date range; unavailable history stays empty." icon={<DataBarVertical16Regular />} className="absolute inset-0 min-h-0 py-4" />;
const count = (value: string | null | undefined) => value == null ? "—" : compact(Number(value));
const number = (value: string | null | undefined) => value == null ? null : Number(value);
const percent = (value: number) => `${(value * 100).toLocaleString("en-GB", { maximumFractionDigits: 1 })}%`;
/** A period strip shows what fits a cell: the newest periods of a long selection. */
const STRIP = 60;
const newest = <T,>(points: T[]) => points.length > STRIP ? points.slice(-STRIP) : points;
const stripNote = (length: number, noun = "periods") => length > STRIP ? `newest ${STRIP} ${noun}` : `${length} ${length === 1 ? noun.replace(/s$/, "") : noun}`;
const outcome = (succeeded: string | null | undefined, failed: string | null | undefined) => [
  { label: "Succeeded", value: number(succeeded), tint: "var(--ios-green)" },
  { label: "Failed", value: number(failed), tint: "var(--ios-red)" },
];
/**
 * A board of four figures and two lists packs cleanly on four columns in reading
 * order. On six, the figures move behind the lists so they stack two by two
 * beside them instead of leaving a hole.
 */
const AFTER_LISTS = "@min-[1256px]:order-1";
const SUBTITLE = {
  hours: "Average activity per covered UTC hour",
  fees: "Final charged fees · transactions, including failed results",
  size: "Uncompressed ledger-close metadata · decimal bytes",
  types: "One category per transaction · includes failed results",
};

/** A research metric as a board: its chart leads, the navigator sits beside it, and the period's figures follow as widgets. */
export function AnalyticsAggregateMetric({ id, range, anchor, update, navigator }: { id: string; range: AnalyticsRange; anchor: string; update: Update; /** The metric navigator widget, placed second on the board. */ navigator?: ReactNode }) {
  const params = useSearchParams();
  const measure = params.get("measure") === "transactions" ? "transactions" : "operations";
  const definition = researchMetric(id)!;
  const taxonomy = definition.taxonomy;
  const read = useAnalyticsAggregate(definition.sourceId ?? id, range, taxonomy ?? measure), data = read.data;
  const chip = categoryChip(definition.category);
  const shell: Shell = {
    title: analyticsMetricTitle(definition),
    subtitle: taxonomy === "single-operation-type-v1" ? "One exact operation type per transaction · includes failed results" : SUBTITLE[definition.preview],
    icon: chip.icon,
    tint: chip.tint,
    toolbar: <AnalyticsRangeControls range={range} anchor={anchor} previous={false} update={update} showComparison={false} showGranularity={["size", "types"].includes(definition.preview)} />,
    navigator,
  };
  const measureToggle = definition.preview === "hours" && (
    <ToggleGroup type="single" size="sm" value={measure} onValueChange={value => value && update({ measure: value })} aria-label="Hourly activity measure"><ToggleGroupItem value="operations">Operations</ToggleGroupItem><ToggleGroupItem value="transactions">Transactions</ToggleGroupItem></ToggleGroup>
  );
  return <>
    <QueryError error={read.error ? `${read.stale ? "Update failed; showing the last checked response. " : ""}${read.error}` : undefined} retry={read.retry} />
    {data && !data.complete && <Alert><Info16Regular /><AlertTitle>{(data.kind === "hours" || data.kind === "fees") && data.observedOnly ? "Observed history" : data.kind === "size" && data.growthComplete ? "Cumulative size unavailable" : "Incomplete history"}</AlertTitle><AlertDescription>{(data.kind === "hours" || data.kind === "fees") && data.observedOnly ? "Charts use recorded dates only; missing dates are excluded. Full-period totals are unavailable." : data.kind === "size" && data.growthComplete ? "Growth for the selected period is available. Cumulative size needs the earlier byte-history baseline to be complete." : "Known observations are shown. Full-period totals are unavailable until the missing history is complete."}</AlertDescription></Alert>}
    <div className="shelf-grid" data-slot="aggregate-chart" data-aggregate-id={id} data-state={read.loading ? "loading" : read.error ? data ? "stale" : "error" : data?.complete ? "ready" : "partial"} aria-busy={read.loading}>
      <div className="bento">
        {read.loading || !data ? <>
          <AnalyticsChartWidget index={0} icon={shell.icon} tint={shell.tint} title={shell.title} subtitle={shell.subtitle} controls={measureToggle || undefined} toolbar={shell.toolbar}
            reading={<ChartHero value={read.loading ? <Placeholder className="h-8 w-28" /> : "—"}>{read.loading ? "Loading the period…" : "Unavailable"}</ChartHero>}>
            {read.loading ? <Placeholder className="absolute inset-0 rounded-xl" /> : <RecordEmpty title="This chart is unavailable" description="The analytical response could not be read. Nothing is shown in its place." icon={<DataBarVertical16Regular />} className="absolute inset-0 min-h-0 py-4" />}
          </AnalyticsChartWidget>
          {navigator}
          {read.loading && Array.from({ length: 4 }, (_, index) => <Widget key={index} size="small" index={index + 2}><Placeholder className="size-full rounded-xl" /></Widget>)}
        </> : data.kind === "hours" ? <HoursBoard data={data} update={update} shell={shell} controls={measureToggle} />
          : data.kind === "fees" ? <FeesBoard data={data} shell={shell} />
          : data.kind === "size" ? <SizeBoard data={data} update={update} range={range} anchor={anchor} shell={shell} />
          : <TypesBoard data={data} update={update} range={range} anchor={anchor} shell={shell} />}
      </div>
    </div>
  </>;
}

/** The days or hours the source covered, with the ledger its figures run through. */
function Coverage({ data, index, hours = false, className }: { data: AnalyticsAggregate; index: number; hours?: boolean; className?: string }) {
  return <AnalyticsCoverageWidget index={index} unit={hours ? "hours" : "days"} loading={false} className={className}
    complete={(hours ? data.range.complete_hour_count : data.range.complete_day_count) ?? null}
    expected={(hours ? data.range.expected_hour_count : data.range.expected_day_count) ?? null}
    subtitle={`Through ledger ${formatExactCount(data.watermark.through_ledger)}`} ledger={data.watermark.through_ledger} />;
}

function HoursBoard({ data, update, shell, controls }: { data: Hours; update: Update; shell: Shell; controls: ReactNode }) {
  const params = useSearchParams();
  const known = data.cells.filter(cell => cell.mean_count_per_hour !== null);
  const mean = (cells: Hours["cells"]) => {
    const covered = cells.filter(cell => cell.total_count !== null), hours = covered.reduce((sum, cell) => sum + cell.complete_hour_count, 0);
    return hours ? covered.reduce((sum, cell) => sum + Number(cell.total_count), 0) / hours : null;
  };
  const byWeekday = week.map((_, day) => mean(data.cells.slice(day * 24, day * 24 + 24)));
  const byHour = Array.from({ length: 24 }, (_, hour) => mean(data.cells.filter(cell => cell.hour === hour)));
  const ranked = [...known].sort((a, b) => Number(b.mean_count_per_hour) - Number(a.mean_count_per_hour));
  const peak = ranked[0], quiet = ranked.at(-1);
  const top = Number(peak?.mean_count_per_hour ?? 0) || 1;
  const cellLabel = (cell: Hours["cells"][number]) => `${week[cell.weekday - 1]} ${String(cell.hour).padStart(2, "0")}:00 UTC`;
  const cellId = (cell: Hours["cells"][number]) => `${cell.weekday - 1}:${cell.hour}`;
  const selected = params.has("weekday") && params.has("hour") ? `${params.get("weekday")}:${params.get("hour")}` : peak ? cellId(peak) : "";
  const busiestDay = byWeekday.reduce<number>((best, value, day) => (value ?? -1) > (byWeekday[best] ?? -1) ? day : best, 0);
  const ratio = peak && quiet && Number(quiet.mean_count_per_hour) > 0 ? Number(peak.mean_count_per_hour) / Number(quiet.mean_count_per_hour) : null;
  const meanText = data.summary.mean_per_hour === null ? "—" : Number(data.summary.mean_per_hour) > 0 && Number(data.summary.mean_per_hour) < .01 ? formatHourlyMean(data.summary.mean_per_hour) : compact(Number(data.summary.mean_per_hour));
  const perHour = (value: number | null) => value === null ? "—" : formatHourlyMean(String(value));
  // A mean in the width of a bar's caption: compact when large, significant digits when tiny.
  const brief = (value: string) => Number(value) >= 1000 ? compact(Number(value)) : formatHourlyMean(value);
  return <>
    <AnalyticsChartWidget index={0} icon={shell.icon} tint={shell.tint} title={shell.title} subtitle={shell.subtitle} controls={controls} toolbar={shell.toolbar}
      reading={<ChartHero value={peak ? formatHourlyMean(peak.mean_count_per_hour!) : "—"} unit={`${data.measure} / hour`}>{peak ? `Busiest hour · ${cellLabel(peak)}` : "No complete observations"}</ChartHero>}>
      <HourlyActivityChart data={data} update={update} />
    </AnalyticsChartWidget>
    {shell.navigator}
    <AnalyticsFigureWidget className={AFTER_LISTS} index={2} icon={<DataBarVertical20Filled />} tint="var(--ios-blue)" label={`${data.observedOnly ? "Observed" : "Total"} ${data.measure}`} subtitle="Selected period" value={count(data.summary.total_count)} exact={data.summary.total_count} note={data.summary.total_count === null ? "Full-period total unavailable" : "including failed results"}>
      <SplitBar index={2} parts={outcome(data.summary.successful_count, data.summary.failed_count)} />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget className={AFTER_LISTS} index={3} icon={<Clock20Filled />} tint="var(--ios-orange)" label={data.observedOnly ? "Average covered hour" : "Average per hour"} subtitle={`${data.measure} / hour`} value={meanText} exact={data.summary.mean_per_hour} note="by UTC hour, 00 to 23">
      <MiniBars index={3} values={byHour} marked={byHour.reduce<number>((best, value, hour) => (value ?? -1) > (byHour[best] ?? -1) ? hour : best, 0)} tint="var(--ios-orange)" />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget className={AFTER_LISTS} index={4} icon={<Timeline20Filled />} tint="var(--ios-indigo)" label="Peak to quiet" subtitle="Busiest against quietest hour" value={ratio === null ? "—" : `${ratio.toLocaleString("en-GB", { maximumFractionDigits: ratio < 10 ? 1 : 0 })}×`} note={ratio === null ? "Needs a non-zero quietest hour" : undefined}>
      <BarRows index={4} rows={[
        { label: "Peak", tint: "var(--ios-indigo)", value: peak ? brief(peak.mean_count_per_hour!) : "—", fraction: peak ? 1 : null },
        { label: "Quiet", tint: "var(--ios-teal)", value: quiet ? brief(quiet.mean_count_per_hour!) : "—", fraction: quiet ? Number(quiet.mean_count_per_hour) / top : null },
      ]} />
    </AnalyticsFigureWidget>
    <Coverage data={data} index={5} hours className={AFTER_LISTS} />
    <AnalyticsRankWidget index={6} icon={<Timeline20Filled />} tint="var(--ios-blue)" title="Busiest hours" subtitle={`${data.measure} per covered hour · pick one to inspect`} listLabel="Busiest hours of the week"
      rows={ranked.slice(0, 7).map(cell => ({ id: cellId(cell), label: cellLabel(cell), value: `${formatHourlyMean(cell.mean_count_per_hour!)} / hour`, share: Number(cell.mean_count_per_hour) / top, pressed: cellId(cell) === selected, title: `${formatExactCount(cell.total_count)} ${data.measure} over ${cell.complete_hour_count} covered hours` }))}
      onToggle={id => { const [weekday, hour] = id.split(":"); update({ weekday, hour }); }} empty="No hour has complete observations in this period." />
    <AnalyticsRankWidget index={7} icon={<DataBarVertical20Filled />} tint="var(--ios-teal)" title="By weekday" subtitle={byWeekday[busiestDay] === null ? "Average per covered hour" : `Busiest · ${week[busiestDay]}`} listLabel="Average activity by weekday"
      rows={week.map((day, index) => ({ id: day, label: day, value: byWeekday[index] === null ? "—" : `${perHour(byWeekday[index])} / hour`, share: (byWeekday[index] ?? 0) / (byWeekday[busiestDay] || 1), color: index === busiestDay ? "var(--ios-teal)" : "color-mix(in oklab, var(--ios-teal) 45%, transparent)" }))} />
  </>;
}

/** The week as a 7 × 24 heat grid with an inspector for one hour. Arrow keys move between hours. */
export function HourlyActivityChart({ data, update }: { data: Hours; update: Update }) {
  const params = useSearchParams(), viewport = useRef<HTMLDivElement>(null);
  const shades = useMemo(() => heatSteps(data.cells.map(cell => number(cell.mean_count_per_hour))), [data.cells]);
  const requested = params.has("weekday") && params.has("hour") ? Number(params.get("weekday")) * 24 + Number(params.get("hour")) : -1;
  const peak = data.cells.reduce((best, cell, index) => Number(cell.mean_count_per_hour ?? -1) > Number(data.cells[best].mean_count_per_hour ?? -1) ? index : best, 0);
  const index = Number.isInteger(requested) && requested >= 0 && requested < 168 ? requested : peak;
  const selected = data.cells[index];
  const select = (index: number) => { const cell = data.cells[index]; update({ weekday: String(cell.weekday - 1), hour: String(cell.hour) }); };
  useEffect(() => {
    const region = viewport.current, cell = region?.querySelectorAll<HTMLButtonElement>("[data-hour-cell]")[index];
    if (!region || !cell) return;
    const bounds = region.getBoundingClientRect(), selectedBounds = cell.getBoundingClientRect();
    const labelWidth = region.querySelector<HTMLElement>("[data-hour-weekday]")?.getBoundingClientRect().width ?? 0;
    if (selectedBounds.left < bounds.left + labelWidth + 4) region.scrollLeft -= bounds.left + labelWidth + 4 - selectedBounds.left;
    else if (selectedBounds.right > bounds.right - 4) region.scrollLeft += selectedBounds.right - bounds.right + 4;
  }, [index]);
  if (!data.cells.some(cell => cell.mean_count_per_hour !== null)) return noData;
  return <div className="absolute inset-0 flex min-w-0 flex-col gap-2">
    <div ref={viewport} className="min-h-0 flex-1 overflow-auto rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ios-blue" tabIndex={0} role="region" aria-label="Hourly activity heatmap">
      <div className="grid h-full min-h-[13.5rem] min-w-[50rem] grid-cols-[2rem_repeat(24,minmax(1.5rem,1fr))] grid-rows-[1.25rem_repeat(7,minmax(1.5rem,1fr))] gap-1" role="group" aria-label={`Average ${data.measure} by weekday and UTC hour. Use arrow keys to inspect hours.`}>
        <span className="sticky left-0 z-10 flex items-center bg-widget-surface text-[10px] text-tertiary" aria-hidden="true">UTC</span>
        {Array.from({ length: 24 }, (_, hour) => <span key={hour} className="flex items-center justify-center text-[10px] text-tertiary tabular" aria-hidden="true">{hour % 3 === 0 || hour === 23 ? String(hour).padStart(2, "0") : ""}</span>)}
        {week.map((day, weekday) => <div key={day} className="contents">
          <span data-hour-weekday className="sticky left-0 z-10 flex items-center bg-widget-surface text-[11px] text-secondary" aria-hidden="true">{day}</span>
          {data.cells.slice(weekday * 24, weekday * 24 + 24).map((cell, hour) => {
            const cellIndex = weekday * 24 + hour;
            return <Tooltip key={cellIndex}><TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" data-hour-cell={cellIndex} tabIndex={cellIndex === index ? 0 : -1} aria-pressed={cellIndex === index}
                aria-label={`${day} ${cell.hour}:00 UTC, ${cell.mean_count_per_hour === null ? "no complete observations" : formatHourlyMean(cell.mean_count_per_hour, 3) + " average " + data.measure}`}
                className="size-full min-h-6 min-w-6 rounded-[5px] border border-transparent transition-transform duration-mid hover:scale-110 hover:ring-1 hover:ring-[var(--ant-color-text-tertiary)] aria-pressed:border-[var(--ant-color-text)] aria-pressed:ring-1 aria-pressed:ring-[var(--ant-color-text)]"
                style={{ backgroundColor: shades[cellIndex] === null ? "var(--ant-color-fill-secondary)" : heatColor(shades[cellIndex]!) }}
                onClick={() => select(cellIndex)} onKeyDown={event => {
                  const offset = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -24, ArrowDown: 24 } as Record<string, number>)[event.key];
                  if (offset === undefined) return;
                  event.preventDefault();
                  const next = Math.max(0, Math.min(167, cellIndex + offset));
                  select(next);
                  viewport.current?.querySelectorAll<HTMLButtonElement>("[data-hour-cell]")[next]?.focus();
                }} />
            </TooltipTrigger><TooltipContent>{day} {String(cell.hour).padStart(2, "0")}:00 UTC · {cell.mean_count_per_hour ?? "Unavailable"} average {data.measure}</TooltipContent></Tooltip>;
          })}
        </div>)}
      </div>
    </div>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Inspect activity hour">
        <Select value={String(selected.weekday - 1)} onValueChange={day => select(Number(day) * 24 + selected.hour)}><SelectTrigger size="sm" className="w-[5.5rem]" aria-label="Activity weekday"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{week.map((day, index) => <SelectItem key={day} value={String(index)}>{day}</SelectItem>)}</SelectGroup></SelectContent></Select>
        <Select value={String(selected.hour)} onValueChange={hour => select((selected.weekday - 1) * 24 + Number(hour))}><SelectTrigger size="sm" className="w-[7.5rem]" aria-label="Activity UTC hour"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{Array.from({ length: 24 }, (_, hour) => <SelectItem key={hour} value={String(hour)}>{String(hour).padStart(2, "0")}:00 UTC</SelectItem>)}</SelectGroup></SelectContent></Select>
        <span className="pl-1.5" title="Each hour is shaded by its rank among the week's 168 hours"><HeatLegend low="Quieter" high="Busier" /></span>
      </div>
      <p className="min-w-0 text-[12px] text-secondary" role="status">{selected.mean_count_per_hour === null ? "No complete observations for this hour in the selected range." : <><strong className="text-[13px] font-semibold text-heading tabular">{formatHourlyMean(selected.mean_count_per_hour)}</strong> / hour · {formatExactCount(selected.total_count)} {data.measure} over {selected.complete_hour_count} covered {selected.complete_hour_count === 1 ? "hour" : "hours"}</>}</p>
    </div>
  </div>;
}

const bandLabel = (band: Fees["intervals"][number]) => band.max_stroops === null ? ">" + stroopsToXlm(band.min_stroops) : "≤" + stroopsToXlm(band.max_stroops);
function FeesBoard({ data, shell }: { data: Fees; shell: Shell }) {
  const bands = data.intervals, known = bands.filter(band => band.count !== null);
  const common = known.reduce<Fees["intervals"][number] | undefined>((best, band) => !best || BigInt(band.count!) > BigInt(best.count!) ? band : best, undefined);
  const paid = bands.map(band => number(band.fee_paid_stroops));
  const totalPaid = number(data.summary.fee_paid_stroops), quantiles = data.summary.quantiles;
  const scale = (stroops: string | null | undefined) => stroops == null || quantiles?.p99_stroops == null ? null : Math.log10(Number(stroops) + 1) / (Math.log10(Number(quantiles.p99_stroops) + 1) || 1);
  const xlm = (stroops: string | null | undefined) => stroops == null ? "—" : stroopsToXlm(stroops);
  return <>
    <AnalyticsChartWidget index={0} icon={shell.icon} tint={shell.tint} title={shell.title} subtitle={shell.subtitle} toolbar={shell.toolbar}
      reading={<ChartHero value={common ? bandLabel(common) : "—"} unit="XLM">{common ? `Most common fee band · ${formatCountPercentage(common.count, data.summary.transaction_count)} of transactions` : "No complete observations"}</ChartHero>}
      legend={<LegendKey color="var(--ios-blue)">Transactions per fee band</LegendKey>} footer={<span className="text-tertiary">Fee upper bound · XLM</span>}>
      <FeeDistributionChart data={data} />
    </AnalyticsChartWidget>
    {shell.navigator}
    <AnalyticsFigureWidget className={AFTER_LISTS} index={2} icon={<Receipt20Filled />} tint="var(--ios-indigo)" label={data.observedOnly ? "Observed transactions" : "Transactions"} subtitle="Selected period" value={count(data.summary.transaction_count)} exact={data.summary.transaction_count} note={data.summary.transaction_count === null ? "Full-period total unavailable" : "fee-bumps count once"}>
      <SplitBar index={2} parts={outcome(data.summary.successful_transaction_count, data.summary.failed_transaction_count)} />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget className={AFTER_LISTS} index={3} icon={<Money20Filled />} tint="var(--ios-pink)" label={data.observedOnly ? "Observed fees" : "Paid fees"} subtitle="XLM" value={data.summary.fee_paid_stroops === null ? "—" : compact(Number(stroopsToXlm(data.summary.fee_paid_stroops)))} exact={data.summary.fee_paid_stroops === null ? null : stroopsToXlm(data.summary.fee_paid_stroops) + " XLM"} note="by fee band, low to high">
      <MiniBars index={3} values={paid} marked={paid.reduce<number>((best, value, band) => (value ?? -1) > (paid[best] ?? -1) ? band : best, 0)} tint="var(--ios-pink)" />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget className={AFTER_LISTS} index={4} icon={<Timeline20Filled />} tint="var(--ios-orange)" label="Period median" subtitle="XLM · all period transactions" value={xlm(quantiles?.p50_stroops)} note={quantiles ? "Percentiles on a log scale" : "Percentiles unavailable"}>
      <BarRows index={4} rows={[["p50", quantiles?.p50_stroops], ["p90", quantiles?.p90_stroops], ["p99", quantiles?.p99_stroops]].map(([label, value]) => ({ label: label as string, tint: "var(--ios-orange)", value: xlm(value), fraction: scale(value) }))} />
    </AnalyticsFigureWidget>
    <Coverage data={data} index={5} className={AFTER_LISTS} />
    <AnalyticsRankWidget index={6} icon={<Receipt20Filled />} tint="var(--ios-red)" title="Failed by fee band" subtitle="Share of each band's transactions that failed" listLabel="Failed share by fee band"
      rows={bands.map(band => ({ id: band.id, label: `${bandLabel(band)} XLM`, detail: band.failed_count === null ? undefined : `${formatExactCount(band.failed_count)} of ${formatExactCount(band.count)}`, value: formatCountPercentage(band.failed_count, band.count), share: band.failed_count === null || !Number(band.count) ? 0 : Number(band.failed_count) / Number(band.count), color: "var(--ios-red)" }))} />
    <AnalyticsRankWidget index={7} icon={<Money20Filled />} tint="var(--ios-pink)" title="Fees paid by band" subtitle="XLM paid and share of all fees" listLabel="Fees paid by fee band"
      rows={bands.map((band, index) => ({ id: band.id, label: `${bandLabel(band)} XLM`, detail: paid[index] === null || !totalPaid ? undefined : `${percent(paid[index]! / totalPaid)} of all fees`, value: band.fee_paid_stroops === null ? "—" : `${compact(Number(stroopsToXlm(band.fee_paid_stroops)))} XLM`, share: paid[index] === null || !totalPaid ? 0 : paid[index]! / totalPaid, color: "var(--ios-pink)" }))} />
  </>;
}

/** Transactions per fee band, as horizontal bars that fill their container. */
export function FeeDistributionChart({ data }: { data: Fees }) {
  if (!data.intervals.some(band => band.count !== null)) return noData;
  const points = data.intervals.map(band => ({ ...band,
    label: bandLabel(band),
    rangeLabel: band.max_stroops === null ? `Above ${stroopsToXlm(band.min_stroops)} XLM` : `${band.min_inclusive ? "From" : "Above"} ${stroopsToXlm(band.min_stroops)} to ${stroopsToXlm(band.max_stroops)} XLM`,
    value: band.count === null ? null : Number(band.count),
  }));
  return <ChartContainer role="group" config={{ value: { label: "Transactions", color: "var(--ios-blue)" } }} className="absolute inset-0 aspect-auto" aria-label={(data.observedOnly ? "Observed paid" : "Paid") + " transaction fee distribution, seven fee ranges in XLM"}>
    <BarChart data={points} layout="vertical" accessibilityLayer margin={{ left: 0, right: 12, top: 4, bottom: 0 }}>
      <CartesianGrid horizontal={false} />
      <XAxis type="number" tickFormatter={v => compact(v)} minTickGap={32} tickLine={false} axisLine={false} />
      <YAxis type="category" dataKey="label" width={88} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} interval={0} />
      <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, items) => items[0]?.payload.rangeLabel ?? "Fee range · XLM"} formatter={(_, __, item) => <div className="flex flex-col gap-1"><span>{formatExactCount(item.payload.count)} transactions</span>{!data.observedOnly && <span>{formatExactCount(item.payload.successful_count)} successful · {formatExactCount(item.payload.failed_count)} failed</span>}<span>{item.payload.fee_paid_stroops === null ? "Unavailable" : stroopsToXlm(item.payload.fee_paid_stroops) + " XLM paid"}</span></div>} />} />
      <Bar dataKey="value" fill="var(--color-value)" radius={[0, 5, 5, 0]} maxBarSize={26} isAnimationActive={false} />
    </BarChart>
  </ChartContainer>;
}

function SizeBoard({ data, update, range, anchor, shell }: { data: Size; update: Update; range: AnalyticsRange; anchor: string; shell: Shell }) {
  const params = useSearchParams();
  const added = historySizeView(data, params.get("size_view")) === "added";
  const hasCumulative = data.points.some(point => point.cumulative_bytes !== null);
  const points = data.points, strip = newest(points);
  const partialTail = chartPeriodAnnotations(points.map(point => chartPeriod(point, number(added ? point.added_bytes : point.cumulative_bytes))), range.granularity, anchor).at(-1);
  const growth = [...points].filter(point => point.added_bytes !== null).sort((a, b) => Number(b.added_bytes) - Number(a.added_bytes));
  const largest = Number(growth[0]?.added_bytes ?? 0) || 1;
  const bytes = (value: number | null) => value === null ? "—" : formatHistoryBytes(String(Math.round(value)));
  const perLedger = strip.map(point => point.added_bytes === null || !Number(point.ledger_count) ? null : Number(point.added_bytes) / Number(point.ledger_count));
  const pace = strip.map(point => point.added_bytes === null || !Number(point.cumulative_bytes) ? null : Number(point.added_bytes) / Number(point.cumulative_bytes));
  const every = Math.max(1, Math.ceil(strip.length / 4));
  return <>
    <AnalyticsChartWidget index={0} icon={shell.icon} tint={shell.tint} title={shell.title} subtitle={shell.subtitle} toolbar={shell.toolbar}
      controls={<ToggleGroup type="single" size="sm" value={added ? "added" : "cumulative"} onValueChange={value => value && update({ size_view: value })} aria-label="History size measure"><ToggleGroupItem value="cumulative" disabled={!hasCumulative} title={!hasCumulative ? "The earlier byte-history baseline is incomplete" : undefined}>Cumulative<span className="sr-only"> history</span></ToggleGroupItem><ToggleGroupItem value="added">Added<span className="sr-only"> per period</span></ToggleGroupItem></ToggleGroup>}
      reading={<ChartHero value={formatHistoryBytes(added ? data.summary.added_bytes : data.summary.end_cumulative_bytes)}>{added ? "added in the period" : "of history at period end"}<PartialPeriodBadge coverage={partialTail} /></ChartHero>}
      legend={<LegendKey color="var(--ios-blue)">{added ? "Bytes added per period" : "History at the end of each period"}</LegendKey>}
      footer={partialTail?.calendarDays === 1 ? <PartialPeriodNotice coverage={partialTail} /> : <span className="text-tertiary">{added ? "Each period's own growth" : "Cumulative; never summed"}{data.baseline.origin_date ? ` · history origin ${dateLabel(data.baseline.origin_date, true)}` : ""}</span>}>
      <HistorySizeChart data={data} update={update} range={range} anchor={anchor} />
    </AnalyticsChartWidget>
    {shell.navigator}
    <AnalyticsFigureWidget index={2} icon={<Storage20Filled />} tint="var(--ios-blue)" label="History at period end" subtitle="Uncompressed XDR" value={formatHistoryBytes(data.summary.end_cumulative_bytes)} exact={data.summary.end_cumulative_bytes === null ? null : data.summary.end_cumulative_bytes + " bytes"} note={data.summary.end_cumulative_bytes === null ? "Needs the earlier baseline" : undefined}>
      <Spark values={strip.map(point => number(point.cumulative_bytes))} tint="var(--ios-blue)" index={2} height={56} live={false} />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget index={3} icon={<DataBarVertical20Filled />} tint="var(--ios-green)" label="Added in period" subtitle="Growth of history" value={formatHistoryBytes(data.summary.added_bytes)} exact={data.summary.added_bytes === null ? null : data.summary.added_bytes + " bytes"} note={stripNote(points.length)}>
      <MiniBars index={3} values={strip.map(point => number(point.added_bytes))} tint="var(--ios-green)" />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget index={4} icon={<Timeline20Filled />} tint="var(--ios-yellow)" label="Ledgers measured" subtitle="Closed in the period" value={count(data.summary.ledger_count)} exact={data.summary.ledger_count} note="ledgers per period">
      <Spark values={strip.map(point => number(point.ledger_count))} tint="var(--ios-yellow)" index={4} height={56} live={false} />
    </AnalyticsFigureWidget>
    <Coverage data={data} index={5} />
    <AnalyticsRankWidget index={6} icon={<Storage20Filled />} tint="var(--ios-green)" title="Largest periods" subtitle="Most history added" listLabel="Periods that added the most history"
      rows={growth.slice(0, 7).map(point => ({ id: point.start, label: periodLabel(point.start, point.end), detail: `${formatExactCount(point.ledger_count)} ledgers`, value: formatHistoryBytes(point.added_bytes), share: Number(point.added_bytes) / largest, title: `${formatExactCount(point.added_bytes)} bytes` }))} empty="No period has complete growth in this range." />
    <AnalyticsProfileWidget index={7} icon={<DataBarVertical20Filled />} tint="var(--ios-orange)" title="Bytes per ledger" subtitle={stripNote(points.length)} unit="heaviest" every={every}
      bars={strip.map((point, index) => ({ label: dateLabel(point.start), reading: bytes(perLedger[index]), value: perLedger[index] }))} />
    <AnalyticsProfileWidget index={8} icon={<Timeline20Filled />} tint="var(--ios-teal)" title="Growth per period" subtitle="Added as a share of history" unit="fastest" every={every}
      bars={strip.map((point, index) => ({ label: dateLabel(point.start), reading: pace[index] === null ? "—" : `${(pace[index]! * 100).toLocaleString("en-GB", { maximumSignificantDigits: 3 })}%`, value: pace[index] }))} />
  </>;
}

/** Ledger history size over the period, cumulative or added, as an area that fills its container. */
export function HistorySizeChart({ data, range, anchor }: { data: Size; update: Update; range:AnalyticsRange; anchor:string }) {
  const params = useSearchParams(), fillId = useId().replaceAll(":", "");
  const added = historySizeView(data, params.get("size_view")) === "added", field = added ? "added_bytes" : "cumulative_bytes";
  const points = data.points.map(point => ({ ...point, value: point[field] === null ? null : Number(point[field]), exact: point[field] }));
  const partialPeriods=chartPeriodAnnotations(points.map(point=>chartPeriod(point, point.value)),range.granularity,anchor);
  if (!points.some(point => point.value !== null)) return noData;
  return <ChartContainer role="group" className="absolute inset-0 aspect-auto" config={{ value: { label: added ? "Added bytes" : "History bytes", color: "var(--ios-blue)" } }} aria-label={`${added ? "Added" : "Cumulative"} uncompressed ledger-history bytes over the selected period`}>
    <AreaChart data={points} accessibilityLayer margin={{ left: 0, right: 8, top: 8 }}><defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--ios-blue)" stopOpacity={.28} /><stop offset="100%" stopColor="var(--ios-blue)" stopOpacity={.01} /></linearGradient></defs>
      <CartesianGrid vertical={false} /><XAxis dataKey="start" tickFormatter={value => dateLabel(value, true)} minTickGap={44} tickLine={false} axisLine={false} /><YAxis domain={added ? [0, "auto"] : ["dataMin", "dataMax"]} tickFormatter={v => formatHistoryBytes(String(Math.max(0, Math.round(v))), 3)} tickLine={false} axisLine={false} width={72} />
      <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, items) => items[0]?.payload ? periodLabel(items[0].payload.start, items[0].payload.end) : "UTC"} formatter={(_, __, item) => <div className="flex flex-col gap-1"><strong>{formatHistoryBytes(item.payload.exact)}</strong><span>{formatExactCount(item.payload.exact)} bytes</span><span>{formatExactCount(item.payload.ledger_count)} ledgers</span>{partialPeriods.find(period=>period.x===item.payload.start)&&<span className="max-w-64 whitespace-normal text-xs text-muted-foreground">{partialPeriods.find(period=>period.x===item.payload.start)?.description}</span>}</div>} />} />
      <Area dataKey="value" type="linear" stroke="var(--color-value)" fill={`url(#${fillId})`} strokeWidth={2} dot={points.length === 1 ? { r: 4 } : false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
      <PartialPeriodMarkers periods={partialPeriods}/>
    </AreaChart>
  </ChartContainer>;
}

/** Series colours: the iOS palette first, then the same hues stepped towards the text and surface colours. */
const PALETTE = ["blue", "green", "orange", "pink", "teal", "yellow", "indigo", "red", "mint"];
const seriesColor = (index: number) => {
  const hue = `var(--ios-${PALETTE[index % PALETTE.length]})`;
  if (index < PALETTE.length) return hue;
  return index < PALETTE.length * 2 ? `color-mix(in oklch, ${hue} 62%, var(--ant-color-text))` : `color-mix(in oklch, ${hue} 50%, var(--widget-surface))`;
};
const operationFamilyPresets = [
  { id: "payments", label: "Payments" },
  { id: "soroban", label: "Soroban" },
  { id: "trading", label: "Trading" },
  { id: "trustlines", label: "Trustlines" },
  { id: "accounts", label: "Account setup" },
  { id: "configuration", label: "Configuration" },
  { id: "mixed", label: "Mixed" },
] as const;

function TypesBoard({ data, update, range, anchor, shell }: { data: Types; update: Update; range: AnalyticsRange; anchor: string; shell: Shell }) {
  const params = useSearchParams();
  const [query, setQuery] = useState("");
  const [showZeroTypes, setShowZeroTypes] = useState(false);
  const exactMode = data.taxonomy === "single-operation-type-v1";
  const ordered = useMemo(() => orderTransactionTypes(data), [data]);
  const allIds = useMemo(() => ordered.map(type => type.id), [ordered]);
  const requested = params.get("types")?.split(",").filter(id => allIds.includes(id));
  const isFiltered = Boolean(requested?.length && requested.length < allIds.length);
  const visible = requested?.length ? requested : allIds;
  const series = useMemo(() => ordered.map((type, index) => ({ ...type, key: "type" + index, color: seriesColor(index) })), [ordered]);
  const activeSeries = series.filter(hasTransactions);
  // With no complete period no type is counted: that is unavailable, not inactive.
  const counted = series.some(type => type.totalCount !== null);
  const zeroSeriesCount = series.filter(type => type.totalCount !== null && !hasTransactions(type)).length;
  const topFiveIds = activeSeries.slice(0, 5).map(type => type.id);
  const needle = query.trim().toLowerCase();
  const listed = exactMode
    ? series.filter(type => {
        const matchesSearch = !needle || type.label.toLowerCase().includes(needle) || type.id.toLowerCase().includes(needle) || (type.family ?? "").toLowerCase().includes(needle);
        if (!matchesSearch) return false;
        if (needle || showZeroTypes || requested?.includes(type.id)) return true;
        return hasTransactions(type);
      })
    : series;
  const selected = series.filter(type => visible.includes(type.id));
  const selectedTotal = isFiltered
    ? selected.some(type => type.totalCount === null) ? null : selected.reduce<bigint>((sum, type) => sum + BigInt(type.totalCount!), BigInt(0)).toString()
    : data.summary.transaction_count;
  const matchesPreset = (ids: readonly string[]) =>
    Boolean(ids.length && isFiltered && ids.length === visible.length && ids.every(id => visible.includes(id)));
  const presets: { id: string; label: string; ids: string[] | null }[] = [
    { id: "all", label: counted ? `All (${activeSeries.length})` : "All", ids: null },
    ...(topFiveIds.length > 0 ? [{ id: "top-5", label: "Top 5", ids: topFiveIds }] : []),
    ...operationFamilyPresets
      .map(preset => ({ id: preset.id, label: preset.label, ids: series.filter(type => (type.family ?? type.id) === preset.id && hasTransactions(type)).map(type => type.id) }))
      .filter(preset => preset.ids.length > 0),
  ];
  const presetChoice = !isFiltered ? "all" : presets.find(preset => preset.ids && matchesPreset(preset.ids))?.id ?? "";
  const toggle = (id: string) => {
    if (exactMode) return update({ types: toggleExactOperationType(allIds, isFiltered ? visible : undefined, id) });
    const next = visible.includes(id) ? visible.filter(shown => shown !== id) : [...visible, id];
    if (next.length) update({ types: next.length === allIds.length ? null : next.join(",") });
  };
  // Families keep the source's order, so the largest is found by count, not by position.
  const leader = largestTransactionType(activeSeries), total = Number(data.summary.transaction_count ?? 0), largest = Number(leader?.totalCount ?? 0) || 1;
  // An incomplete range adds up its complete periods only; the list says so.
  const scope = data.complete ? "" : " in complete periods";
  const strip = newest(data.points), every = Math.max(1, Math.ceil(strip.length / 4));
  const perTransaction = strip.map(point => point.operation_count == null || !Number(point.transaction_count) ? null : Number(point.operation_count) / Number(point.transaction_count));
  const success = strip.map(point => point.successful_transaction_count === null || !Number(point.transaction_count) ? null : Number(point.successful_transaction_count) / Number(point.transaction_count));
  const partialTail = chartPeriodAnnotations(data.points.map(point => chartPeriod(point, number(point.transaction_count))), range.granularity, anchor).at(-1);
  const noun = exactMode ? "operation type" : "operation family";
  return <>
    <AnalyticsChartWidget index={0} icon={shell.icon} tint={shell.tint} title={shell.title} subtitle={shell.subtitle} toolbar={shell.toolbar}
      reading={<ChartHero value={leader ? formatCountPercentage(leader.totalCount, data.summary.transaction_count) : "—"} unit={leader?.label}>{leader ? `Largest ${noun}${scope}` : counted ? `No transactions${scope || " in this range"}` : "No complete observations"}<PartialPeriodBadge coverage={partialTail} /></ChartHero>}
      legend={<span className="text-tertiary">{isFiltered ? `${visible.length} of ${allIds.length} series shown` : `Stacked by ${noun}; colours match the list`}</span>}
      footer={partialTail?.calendarDays === 1 ? <PartialPeriodNotice coverage={partialTail} /> : undefined}>
      <TransactionTypesChart data={data} update={update} range={range} anchor={anchor} />
    </AnalyticsChartWidget>
    {shell.navigator}
    <AnalyticsFigureWidget index={2} icon={<Receipt20Filled />} tint="var(--ios-indigo)" label="Transactions" subtitle="Selected period" value={count(data.summary.transaction_count)} exact={data.summary.transaction_count} note={stripNote(data.points.length)}>
      <MiniBars index={2} values={strip.map(point => number(point.transaction_count))} tint="var(--ios-indigo)" />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget index={3} icon={<DataBarVertical20Filled />} tint="var(--ios-orange)" label="Operations" subtitle="Inside those transactions" value={count(data.summary.operation_count ?? null)} exact={data.summary.operation_count ?? null} note="operations per period">
      <Spark values={strip.map(point => number(point.operation_count))} tint="var(--ios-orange)" index={3} height={56} live={false} />
    </AnalyticsFigureWidget>
    <AnalyticsFigureWidget index={4} icon={<Receipt20Filled />} tint="var(--ios-green)" label="Successful transactions" subtitle="Share that succeeded" value={formatCountPercentage(data.summary.successful_transaction_count, data.summary.transaction_count)} exact={data.summary.successful_transaction_count} note={data.summary.successful_transaction_count === null ? "Outcome split unavailable" : `${count(data.summary.successful_transaction_count)} succeeded`}>
      <SplitBar index={4} parts={outcome(data.summary.successful_transaction_count, data.summary.failed_transaction_count)} />
    </AnalyticsFigureWidget>
    <Coverage data={data} index={5} />
    <AnalyticsRankWidget index={6} icon={<Filter20Filled />} tint="var(--ios-indigo)" title={exactMode ? "Operation types" : "Operation families"} subtitle="Pick a row to show or hide its series" listLabel="Visible transaction types" slot={exactMode ? "exact-operation-filters" : undefined}
      toolbar={exactMode && <>
        {/* One preset at a time, as a segmented choice; pressing the chosen one again shows every type. */}
        <ToggleGroup type="single" aria-label="Operation type presets" value={presetChoice} onValueChange={value => {
          const preset = presets.find(entry => entry.id === value);
          update({ types: preset?.ids ? preset.ids.join(",") : null });
        }}>
          {presets.map(preset => <ToggleGroupItem key={preset.id} value={preset.id}>{preset.label}</ToggleGroupItem>)}
        </ToggleGroup>
        <InputGroup className="h-8">
          <InputGroupAddon><Search16Regular aria-hidden /></InputGroupAddon>
          <InputGroupInput value={query} onChange={event => setQuery(event.target.value)} placeholder="Filter operation types…" aria-label="Search exact operation types" />
          {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" onClick={() => setQuery("")} aria-label="Clear operation type search"><Dismiss16Regular /></InputGroupButton></InputGroupAddon>}
        </InputGroup>
      </>}
      rows={listed.map(type => ({ id: type.id, label: type.label, color: type.color, value: type.totalCount === null ? "—" : compact(Number(type.totalCount)), share: type.totalCount === null ? 0 : Number(type.totalCount) / largest, pressed: isFiltered ? visible.includes(type.id) : true,
        detail: total && type.totalCount !== null ? `${percent(Number(type.totalCount) / total)} of transactions` : undefined, title: type.totalCount === null ? `${type.id} · count unavailable: no complete period` : `${type.id} · ${formatExactCount(type.totalCount)} transactions${scope}` }))}
      onToggle={toggle} filter
      empty={needle ? <>No Stellar operation types match “{query.trim()}”.</> : !counted ? "Type counts are unavailable: no period in this range is complete." : `No operation type has transactions${scope || " in this range"}.`}
      status={<>
        <span role="status">{isFiltered ? <>{visible.length} selected · {formatExactCount(selectedTotal)} transactions ({formatCountPercentage(selectedTotal, data.summary.transaction_count)})</> : !counted ? <>Counts unavailable · no complete period</> : <>All {activeSeries.length} active {exactMode ? "types" : "families"} shown{data.complete ? "" : " · complete periods only"}</>}</span>
        <span className="flex items-center gap-2">
          {exactMode && zeroSeriesCount > 0 && !needle && <Button type="button" variant="subtle-link" size="xs" onClick={() => setShowZeroTypes(prev => !prev)}>{showZeroTypes ? "Hide inactive types" : `Show ${zeroSeriesCount} inactive`}</Button>}
          {isFiltered && <Button type="button" variant="subtle-link" size="xs" onClick={() => update({ types: null })}>Reset filter</Button>}
        </span>
      </>} />
    <AnalyticsProfileWidget index={7} icon={<DataBarVertical20Filled />} tint="var(--ios-orange)" title="Operations per transaction" subtitle={stripNote(data.points.length)} unit="highest" every={every}
      bars={strip.map((point, index) => ({ label: dateLabel(point.start), reading: perTransaction[index] === null ? "—" : perTransaction[index]!.toLocaleString("en-GB", { maximumFractionDigits: 2 }), value: perTransaction[index] }))} />
    <AnalyticsProfileWidget index={8} icon={<Receipt20Filled />} tint="var(--ios-green)" title="Success rate" subtitle="Transactions that succeeded, per period" unit="best" every={every}
      bars={strip.map((point, index) => ({ label: dateLabel(point.start), reading: success[index] === null ? "—" : percent(success[index]!), value: success[index] }))} />
  </>;
}

/** Transactions per period, stacked by type, filling its container. The list widget beside it is its legend and filter. */
export function TransactionTypesChart({ data, range, anchor }: { data: Types; update: Update; range:AnalyticsRange; anchor:string }) {
  const params = useSearchParams();
  const exactMode = data.taxonomy === "single-operation-type-v1";
  const ordered = useMemo(() => orderTransactionTypes(data), [data]);
  const allIds = useMemo(() => ordered.map(type => type.id), [ordered]);
  const requested = params.get("types")?.split(",").filter(id => allIds.includes(id));
  const isFiltered = Boolean(requested?.length && requested.length < allIds.length);
  const visible = requested?.length ? requested : allIds;
  const series = useMemo(() => ordered.map((type, index) => ({ ...type, key: "type" + index, color: seriesColor(index) })), [ordered]);
  const visibleBars = useMemo(
    () => series.filter(type => visible.includes(type.id) && (!exactMode || hasTransactions(type) || requested?.includes(type.id))),
    [series, visible, exactMode, requested],
  );
  const points = useMemo(
    () => data.points.map(point => ({ ...point, ...Object.fromEntries(series.map(type => { const count = point.by_type.find(row => row.id === type.id)?.count; return [type.key, count == null ? null : Number(count)]; })) })),
    [data.points, series],
  );
  const partialId=useId().replaceAll(":","")+"-partial";
  const partialPeriods=chartPeriodAnnotations(points.map(point=>chartPeriod(point, number(point.transaction_count))),range.granularity,anchor);
  if (!points.some(point => point.transaction_count !== null)) return noData;
  return <ChartContainer role="group" config={Object.fromEntries(series.map(type => [type.key, { label: type.label, color: type.color }]))} className="absolute inset-0 aspect-auto" aria-label={exactMode ? "Transaction counts by exact Stellar operation type over the selected period" : "Transaction counts by operation family over the selected period"}>
    <BarChart data={points} accessibilityLayer margin={{ left: 0, right: 8, top: 8 }}><defs>{visibleBars.map(type=><PartialPeriodPattern key={type.id} id={partialId+type.key} color={type.color}/>)}</defs><CartesianGrid vertical={false} /><XAxis dataKey="start" tickFormatter={v => dateLabel(v, range.days > 366)} minTickGap={42} tickLine={false} axisLine={false} /><YAxis tickFormatter={v => compact(v)} tickLine={false} axisLine={false} width={52} />
      <ChartTooltip content={exactMode ? ({ active, payload }) => {
        if (!active || !payload?.length || !payload[0]?.payload) return null;
        const pt = payload[0].payload;
        const rows = visibleBars
          .map(type => ({ type, count: pt.by_type?.find((r: { id: string }) => r.id === type.id)?.count as string | null | undefined }))
          .filter(row => row.count != null && (visibleBars.length <= 8 || BigInt(row.count) > BigInt(0)))
          .sort((a, b) => {
            const diff = BigInt(b.count ?? "0") - BigInt(a.count ?? "0");
            return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
          });
        const shown = rows.slice(0, 10);
        const hidden = rows.slice(10);
        const hiddenSum = hidden.reduce<bigint>((acc, row) => acc + BigInt(row.count ?? "0"), BigInt(0));
        const selectedPeriodSum = rows.reduce<bigint>((acc, row) => acc + BigInt(row.count ?? "0"), BigInt(0)).toString();
        const clipped = partialPeriods.find(period => period.x === pt.start);
        return <div className="grid min-w-56 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
          <div className="font-medium">{periodLabel(pt.start, pt.end)}{clipped ? (clipped.inProgress ? " · in progress" : " · range edge") : ""}</div>
          <div className="grid gap-1">
            {shown.map(({ type, count }) => <div key={type.id} className="flex items-center justify-between gap-4">
              <span className="flex min-w-0 items-center gap-1.5"><span className="size-2 shrink-0 rounded-full" style={{ background: type.color }} aria-hidden /><span className="truncate text-muted-foreground">{type.label}</span></span>
              <strong className="font-mono tabular-nums">{formatExactCount(count)}</strong>
            </div>)}
            {hidden.length > 0 && <div className="flex items-center justify-between gap-4 text-muted-foreground"><span>+{hidden.length} more operation types</span><span className="font-mono tabular-nums">{formatExactCount(hiddenSum.toString())}</span></div>}
          </div>
          <div className="flex items-center justify-between gap-4 border-t pt-1 font-medium">
            <span>{isFiltered ? "Selected total" : "Period total"}</span>
            <span className="font-mono tabular-nums">{formatExactCount(isFiltered ? selectedPeriodSum : pt.transaction_count)}</span>
          </div>
        </div>;
      } : <ChartTooltipContent labelFormatter={(_, items) => { const start = items[0]?.payload?.start; const clipped = partialPeriods.find(period => period.x === start); return items[0]?.payload ? periodLabel(items[0].payload.start, items[0].payload.end)+(clipped ? (clipped.inProgress ? " · in progress" : " · range edge") : "") : "UTC"; }} formatter={(_, key, item) => { const type = series.find(type => type.key === key), count = item.payload.by_type.find((row: { id: string }) => row.id === type?.id)?.count; return <div className="flex w-full justify-between gap-4"><span>{type?.label}</span><strong className="font-mono">{formatExactCount(count)}</strong></div>; }} />} />
      {visibleBars.map((type, index) => <Bar key={type.id} dataKey={type.key} stackId="types" fill={`var(--color-${type.key})`} radius={index === visibleBars.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={48} isAnimationActive={false} >{points.map(point=><Cell key={point.start} fill={partialPeriods.some(period=>period.x===point.start)?`url(#${partialId+type.key})`:`var(--color-${type.key})`}/>)}</Bar>)}
      <PartialPeriodMarkers periods={partialPeriods.map(period=>({...period,value:null}))}/>
    </BarChart>
  </ChartContainer>;
}
