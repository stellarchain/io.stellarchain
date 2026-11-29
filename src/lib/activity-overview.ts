import {
  analyticsAnchor,
  parseRange,
  type AnalyticsRange,
} from "./analytics-model";
import { dayOffset } from "./utc-day";
import {
  formatCountPercentage,
  type AnalyticsAggregate,
} from "./analytics-aggregates";

export type ActivitySection = "transactions" | "operations";
export type ActivityTypesData = Extract<AnalyticsAggregate, { kind: "types" }>;

export function activityOverviewRange(
  now: number,
  requested: string | null,
): AnalyticsRange | null {
  const anchor = analyticsAnchor(now);
  if (!anchor) return null;
  const preset = ["7d", "30d", "90d", "1y", "all"].includes(requested ?? "")
    ? requested!
    : "30d";
  return parseRange(
    new URLSearchParams({ range: preset, granularity: "1d" }),
    anchor,
  );
}

function ratio(
  numerator: string | null | undefined,
  denominator: string | null | undefined,
) {
  if (
    numerator == null ||
    denominator == null ||
    BigInt(denominator) === BigInt(0)
  )
    return null;
  const divisor = BigInt(denominator);
  const hundredths =
    (BigInt(numerator) * BigInt(100) + divisor / BigInt(2)) / divisor;
  return `${hundredths / BigInt(100)}.${(hundredths % BigInt(100)).toString().padStart(2, "0")}`;
}

/** Source adapters already reconcile counts. Keep exact strings for totals and tooltips. */
export function activityOverviewModel(
  data: ActivityTypesData | undefined,
  range: AnalyticsRange,
  section: ActivitySection,
) {
  const byDay = new Map<string, ActivityTypesData["points"][number] | null>();
  for (const point of data?.points ?? []) {
    const day = point.start.slice(0, 10);
    byDay.set(day, byDay.has(day) ? null : point);
  }
  const points = Array.from({ length: range.days }, (_, index) => {
    const date = dayOffset(range.from, index),
      point = byDay.get(date);
    const valid =
      point?.state === "complete" &&
      point.complete_day_count === 1 &&
      point.expected_day_count === 1 &&
      point.end.slice(0, 10) === dayOffset(date, 1);
    const exact = valid
      ? ((section === "transactions"
          ? point.transaction_count
          : point.operation_count) ?? null)
      : null;
    return {
      date,
      exact,
      value: exact === null ? null : Number(exact),
      successfulExact: valid ? point.successful_transaction_count : null,
      failedExact: valid ? point.failed_transaction_count : null,
      successful:
        valid && point.successful_transaction_count !== null
          ? Number(point.successful_transaction_count)
          : null,
      failed:
        valid && point.failed_transaction_count !== null
          ? Number(point.failed_transaction_count)
          : null,
    };
  });
  const summary = data?.complete ? data.summary : undefined;
  const total =
    (section === "transactions"
      ? summary?.transaction_count
      : summary?.operation_count) ?? null;
  const peak =
    total === null || points.some((point) => point.exact === null)
      ? null
      : points.reduce<{ date: string; value: string } | null>(
          (best, point) =>
            !best || BigInt(point.exact!) > BigInt(best.value)
              ? { date: point.date, value: point.exact! }
              : best,
          null,
        );
  const families = !summary
    ? []
    : data!.types
        .map((type) => {
          const count =
            summary.by_type.find((row) => row.id === type.id)?.count ?? null;
          return {
            ...type,
            count,
            percentage: formatCountPercentage(count, summary.transaction_count),
          };
        })
        .sort((a, b) =>
          BigInt(a.count ?? "0") > BigInt(b.count ?? "0")
            ? -1
            : BigInt(a.count ?? "0") < BigInt(b.count ?? "0")
              ? 1
              : a.id.localeCompare(b.id),
        );
  return {
    points,
    total,
    peak,
    families,
    average: ratio(total, String(range.days)),
    operationsPerTransaction: ratio(
      summary?.operation_count,
      summary?.transaction_count,
    ),
    success: formatCountPercentage(
      summary?.successful_transaction_count,
      summary?.transaction_count,
    ),
    covered: points.filter((point) => point.exact !== null).length,
  };
}
