import { STELLAR_HISTORY_START } from "./chain-history";
export type Aggregation = "sum" | "mean" | "last";
// Network state starts at 0 for stable server/client hydration. That is a
// loading sentinel, not a real UTC anchor for historical API requests.
export function analyticsAnchor(now: number): string | null {
  if (!Number.isFinite(now) || now <= 0) return null;
  const date = new Date(now);
  return Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 10)
    : null;
}
export interface AnalyticsRange {
  preset: string;
  from: string;
  to: string;
  days: number;
  previousFrom: string;
  previousTo: string;
  granularity: "1d" | "1w" | "1mo";
}
export interface Observation {
  timestamp: string;
  value?: unknown;
  complete?: boolean;
  as_of?: string;
  breakdown?: Record<string, unknown>[];
  remainder?: string;
}
export interface Comparison {
  current: number | null;
  previous: number | null;
  change: number | null;
  currentCount: number;
  previousCount: number;
  reason: string | null;
}
export function dayOffset(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function validDay(value: string | null): value is string {
  return (
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function parseRange(
  params: URLSearchParams,
  anchor: string,
): AnalyticsRange {
  const allowed: Record<string, number> = {
    "24h": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "1y": 365,
    "2y": 730,
    "5y": 1826,
    "10y": 3652,
    all: 1,
  };
  let preset = params.get("range") ?? "30d";
  let to = dayOffset(anchor, -1),
    days = allowed[preset] ?? 30,
    from = dayOffset(to, 1 - days);
  if (/^(1|2|5|10)y$/.test(preset)) {
    from = calendarYearsAgo(dayOffset(to, 1), Number(preset.slice(0, -1)));
    days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  }
  if (preset === "all") {
    from = STELLAR_HISTORY_START;
    days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  }
  const a = params.get("from"),
    b = params.get("to");
  if (
    preset === "custom" &&
    validDay(a) &&
    validDay(b) &&
    a <= b &&
    b < anchor
  ) {
    const count = Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
    if (count >= 1 && a >= STELLAR_HISTORY_START) {
      from = a;
      to = b;
      days = count;
    } else preset = "30d";
  } else if (!allowed[preset]) preset = "30d";
  if (preset === "30d" && params.get("range") !== "30d") {
    days = 30;
    to = dayOffset(anchor, -1);
    from = dayOffset(to, -29);
  }
  const gran = params.get("granularity");
  return {
    preset,
    from,
    to,
    days,
    previousFrom: dayOffset(from, -days),
    previousTo: dayOffset(from, -1),
    granularity: gran === "1w" || gran === "1mo" ? gran : gran === "1d" ? "1d" : days > 366 ? "1mo" : "1d",
  };
}
export function aggregate(values: number[], mode: Aggregation) {
  return !values.length
    ? null
    : mode === "last"
      ? values.at(-1)!
      : mode === "mean"
        ? values.reduce((s, v) => s + v, 0) / values.length
        : values.reduce((s, v) => s + v, 0);
}
export function compareObservations(
  rows: Observation[],
  range: AnalyticsRange,
  mode: Aggregation,
): Comparison {
  const byDay = new Map(rows.map((row) => [row.timestamp.slice(0, 10), row]));
  const collect = (from: string) =>
    Array.from({ length: range.days }, (_, i) =>
      byDay.get(dayOffset(from, i)),
    ).filter(
      (row): row is Observation =>
        !!row &&
        row.complete !== false &&
        row.value !== null &&
        row.value !== undefined &&
        Number.isFinite(Number(row.value)),
    );
  const currentRows = collect(range.from),
    previousRows = collect(range.previousFrom);
  const current =
    currentRows.length === range.days
      ? aggregate(
          currentRows.map((r) => Number(r.value)),
          mode,
        )
      : null;
  const previous =
    previousRows.length === range.days
      ? aggregate(
          previousRows.map((r) => Number(r.value)),
          mode,
        )
      : null;
  return {
    current,
    previous,
    change:
      current !== null && previous !== null && previous !== 0
        ? (current / previous - 1) * 100
        : null,
    currentCount: currentRows.length,
    previousCount: previousRows.length,
    reason:
      currentRows.length !== range.days
        ? "Selected period has missing or incomplete UTC days"
        : previousRows.length !== range.days
          ? "Previous period has incomplete coverage"
          : previous === 0
            ? "Previous period is zero; percentage growth is undefined"
            : null,
  };
}
export function metricAggregation(
  category: string,
  key: string,
  unit: string,
): Aggregation {
  if (
    [
      "weekly_active",
      "monthly_active",
      "retention_7d",
      "retention_30d",
    ].includes(key)
  )
    return "last";
  if (
    unit === "ratio" ||
    unit === "price" ||
    /^(p50|p90|p95|p99)$/.test(key) ||
    [
      "active",
      "callers",
      "senders",
      "receivers",
      "returning",
      "reactivated",
    ].includes(key) ||
    category === "accounts"
  )
    return "mean";
  return "sum";
}
export const aggregationLabel = (mode: Aggregation) =>
  mode === "sum"
    ? "Period total"
    : mode === "mean"
      ? "Mean daily value"
      : "Latest complete observation";
export function groupObservations(
  rows: { date: string; value: number | null; previous?: number | null }[],
  granularity: AnalyticsRange["granularity"],
  mode: Aggregation,
) {
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    let key = row.date;
    if (granularity === "1w") {
      const day = new Date(row.date).getUTCDay();
      key = dayOffset(row.date, -((day + 6) % 7));
    } else if (granularity === "1mo") key = row.date.slice(0, 7) + "-01";
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([date, values]) => ({
    date,
    value: values.some((r) => r.value === null)
      ? null
      : aggregate(
          values.map((r) => r.value!),
          mode,
        ),
    previous: values.some((r) => r.previous == null)
      ? null
      : aggregate(
          values.map((r) => r.previous!),
          mode,
        ),
    observations: values.length,
  }));
}
export function shiftAnalyticsWindow(range: AnalyticsRange, direction: -1 | 1, anchor: string) {
  const from = dayOffset(range.from, direction * range.days), to = dayOffset(range.to, direction * range.days);
  return range.preset === "all" || from < STELLAR_HISTORY_START || to >= anchor ? null : { range: "custom", from, to, day: null };
}
export function analyticsDailySeries(rows: Observation[], range: AnalyticsRange) {
  const byDay = new Map(rows.map(row => [row.timestamp.slice(0, 10), row]));
  const value = (row?: Observation) => row?.complete !== false && row?.value != null && Number.isFinite(Number(row.value)) ? Number(row.value) : null;
  return Array.from({ length: range.days }, (_, i) => ({ date: dayOffset(range.from, i), value: value(byDay.get(dayOffset(range.from, i))), previous: value(byDay.get(dayOffset(range.previousFrom, i))) }));
}
export function analyticsEvidenceRow(rows: Observation[], selectedDay: string) {
  return rows.find(row => row.timestamp.slice(0, 10) === selectedDay);
}

export function calendarYearsAgo(day: string, years: number) {
  const date = new Date(day + "T00:00:00Z"), month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}
/** Read only the requested closed dates; retain source strings and missing coverage. */
export async function loadAnalyticsHistory(id: string, through: string, from: string,
  read: (path: string) => Promise<{ _embedded: { records: Observation[] }; _links?: { next?: { href?: string } }; has_more?: boolean }>) {
  from = from < STELLAR_HISTORY_START ? STELLAR_HISTORY_START : from;
  const wanted = Math.round((Date.parse(through) - Date.parse(from)) / 86400000) + 1;
  const limit = Math.min(1000, Math.max(1, wanted));
  let before = dayOffset(through, 1), cursor: string | null = null;
  const records = new Map<string, Observation>();
  for (let page = 0; page < Math.ceil(wanted / limit) + 1; page++) {
    const params = new URLSearchParams({ limit: String(limit), order: "desc", granularity: "1d", before });
    if (cursor) params.set("cursor", cursor);
    const response = await read(`/statistics/${id}?${params}`);
    const rows = response._embedded.records;
    if (!rows.length) break;
    const dates = rows.map(row => row.timestamp.slice(0, 10));
    if (dates.some(date => !validDay(date) || date >= before)) throw new Error("The provider returned an inconsistent history page. Please try again.");
    for (const row of rows) if (row.timestamp.slice(0, 10) >= from) records.set(row.timestamp.slice(0, 10), row);
    const oldest = dates.reduce((a, b) => a < b ? a : b);
    if (oldest <= from || (rows.length < limit && !response._links?.next?.href && response.has_more !== true)) break;
    before = oldest;
    cursor = null;
    try { const linked = response._links?.next?.href; if (linked) cursor = new URL(linked, "https://explorer.invalid").searchParams.get("cursor"); } catch { /* Use the verified oldest date for malformed continuation links. */ }
    if (cursor && cursor.length > 256) throw new Error("The history continuation is invalid. Please try again.");
    if (page === Math.ceil(wanted / limit)) throw new Error("The requested history could not be completed. Try a shorter period.");
  }
  return { _embedded: { records: [...records.values()].sort((a, b) => b.timestamp.localeCompare(a.timestamp)) } };
}
