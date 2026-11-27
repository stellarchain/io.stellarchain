import { dayOffset, validDay, type AnalyticsRange } from "./analytics-model";

export interface PeriodCoverage {
  label: string;
  description: string;
  includedDays: number;
  calendarDays: number;
  inProgress: boolean;
  from: string;
  to: string;
}
export interface PartialPeriodAnnotation extends PeriodCoverage {
  x: string;
  value: number | null;
}
const shortDate = (day: string) =>
  new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Calendar clipping is distinct from missing data. Values and comparisons stay unchanged. */
export function calendarPeriodCoverage(
  from: string,
  to: string,
  granularity: AnalyticsRange["granularity"],
  anchor: string,
  openDay = false,
): PeriodCoverage | null {
  if (!validDay(from) || !validDay(to) || !validDay(anchor) || from > to)
    return null;
  const date = new Date(from + "T00:00:00Z");
  const start =
    granularity === "1w"
      ? dayOffset(from, -((date.getUTCDay() + 6) % 7))
      : granularity === "1mo"
        ? from.slice(0, 7) + "-01"
        : from;
  const end =
    granularity === "1w"
      ? dayOffset(start, 6)
      : granularity === "1mo"
        ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
            .toISOString()
            .slice(0, 10)
        : from;
  if (to > end) return null;
  const includedDays =
    Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const calendarDays =
    Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  if (includedDays === calendarDays && !(granularity === "1d" && openDay))
    return null;
  const inProgress = start <= anchor && anchor <= end;
  const word =
    granularity === "1w" ? "week" : granularity === "1mo" ? "month" : "day";
  const label =
    granularity === "1d" && inProgress ? "Day in progress" : `Partial ${word}`;
  const dates = shortDate(from) + (from === to ? "" : " – " + shortDate(to));
  const description =
    granularity === "1d"
      ? inProgress
        ? `${dates} is still in progress. Its running total is not a full-day total.`
        : `${dates} has incomplete observations; its total is provisional.`
      : `${includedDays} of ${calendarDays} UTC days included (${dates}). ${inProgress ? `This ${word} is still in progress.` : `The selected range covers only part of this ${word}.`}`;
  return {
    label,
    description,
    includedDays,
    calendarDays,
    inProgress,
    from,
    to,
  };
}
export function chartPeriodAnnotations(
  periods: { date: string; from: string; to: string; value: number | null }[],
  granularity: AnalyticsRange["granularity"],
  anchor: string,
): PartialPeriodAnnotation[] {
  return periods.flatMap((period) => {
    if (period.value === null || !Number.isFinite(period.value)) return [];
    const coverage = calendarPeriodCoverage(
      period.from,
      period.to,
      granularity,
      anchor,
    );
    return coverage
      ? [{ ...coverage, x: period.date, value: period.value }]
      : [];
  });
}
