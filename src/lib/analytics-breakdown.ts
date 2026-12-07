import { groupObservations, type Aggregation, type AnalyticsRange } from "./analytics-model";
import { dayOffset, validDay } from "./utc-day";

export interface AnalyticsDay { date: string; value: number | null; previous?: number | null }
export interface AnalyticsPeriod {
  date: string; from: string; to: string;
  previousFrom: string; previousTo: string;
  value: number | null; previous: number | null; change: number | null;
  partial: boolean;
}
function percentageChange(value: number | null, previous: number | null) {
  if (value === null || previous === null || previous === 0) return null;
  const result = (value / previous - 1) * 100;
  return Number.isFinite(result) ? result : null;
}

export function analyticsPeriodRows(daily: AnalyticsDay[], range: AnalyticsRange, mode: Aggregation, granularity: AnalyticsRange["granularity"]): AnalyticsPeriod[] {
  const grouped = groupObservations(daily, granularity, mode);
  return grouped.map((point, index) => {
    const from = point.date < range.from ? range.from : point.date;
    const to = grouped[index + 1] ? dayOffset(grouped[index + 1].date, -1) : range.to;
    const previous = point.previous ?? null;
    const calendarEnd = granularity === "1w" ? dayOffset(point.date, 6) : granularity === "1mo"
      ? new Date(Date.UTC(Number(point.date.slice(0, 4)), Number(point.date.slice(5, 7)), 0)).toISOString().slice(0, 10)
      : point.date;
    return {
      date: point.date, from, to,
      previousFrom: dayOffset(from, -range.days), previousTo: dayOffset(to, -range.days),
      value: point.value, previous, change: percentageChange(point.value, previous),
      partial: from !== point.date || to !== calendarEnd,
    };
  });
}
export function findAnalyticsPeriod(rows: AnalyticsPeriod[], day: string | null) {
  if (!validDay(day)) return undefined;
  return rows.find(row => row.date === day || (row.from <= day && row.to >= day));
}
/**
 * The highest and lowest period and the largest move between neighbours. Only
 * full calendar periods are ranked: a week or month that the selected range
 * clips, or that has not ended, is plotted but is not a week or a month, so it
 * is counted in `partialPeriods` and left out of every comparison.
 */
export function analyticsPeriodHighlights(rows: AnalyticsPeriod[]): {
  highest: AnalyticsPeriod | null; lowest: AnalyticsPeriod | null;
  move: { period: AnalyticsPeriod; previous: AnalyticsPeriod; change: number } | null;
  /** Full periods with a value: the ones ranked. */
  completePeriods: number;
  /** Clipped or open periods with a value: plotted, not ranked. */
  partialPeriods: number;
} {
  const result: ReturnType<typeof analyticsPeriodHighlights> = { highest: null, lowest: null, move: null, completePeriods: 0, partialPeriods: 0 };
  const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  for (let index = 0; index < ordered.length; index++) {
    const period = ordered[index];
    if (period.value === null || !Number.isFinite(period.value)) continue;
    if (period.partial) { result.partialPeriods++; continue; }
    result.completePeriods++;
    if (!result.highest || period.value >= result.highest.value!) result.highest = period;
    if (!result.lowest || period.value <= result.lowest.value!) result.lowest = period;
    const prior = ordered[index - 1];
    if (!prior || prior.partial || dayOffset(prior.to, 1) !== period.from || prior.value === null || !Number.isFinite(prior.value)) continue;
    const change = percentageChange(period.value, prior.value);
    if (change !== null && (!result.move || Math.abs(change) >= Math.abs(result.move.change))) result.move = { period, previous: prior, change };
  }
  return result;
}
export function analyticsDailyHighlights(daily: AnalyticsDay[]): {
  highest: AnalyticsDay | null; lowest: AnalyticsDay | null;
  move: { date: string; previousDate: string; change: number } | null; completeDays: number;
} {
  const result: ReturnType<typeof analyticsDailyHighlights> = { highest: null, lowest: null, move: null, completeDays: 0 };
  const ordered = [...daily].sort((a, b) => a.date.localeCompare(b.date));
  for (let index = 0; index < ordered.length; index++) {
    const point = ordered[index];
    if (point.value === null || !Number.isFinite(point.value) || !validDay(point.date)) continue;
    result.completeDays++;
    if (!result.highest || point.value >= result.highest.value!) result.highest = point;
    if (!result.lowest || point.value <= result.lowest.value!) result.lowest = point;
    const prior = ordered[index - 1];
    if (!prior || dayOffset(point.date, -1) !== prior.date || prior.value === null || !Number.isFinite(prior.value)) continue;
    const change = percentageChange(point.value, prior.value);
    if (change !== null && (!result.move || Math.abs(change) >= Math.abs(result.move.change))) result.move = { date: point.date, previousDate: prior.date, change };
  }
  return result;
}
