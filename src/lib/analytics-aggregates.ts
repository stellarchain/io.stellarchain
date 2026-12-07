import { z } from "zod";
import { sumExactCounts as sum } from "./analytics-arithmetic";
import { feeBandPaidReconciles } from "./analytics-fee-band";
import { type AnalyticsRange } from "./analytics-model";
import { dayOffset, parseUtcDay, UTC_DAY_MS } from "./utc-day";

// Keep exact integer strings through validation; convert only chart coordinates.
const integer = z.union([z.string().max(128).regex(/^(0|[1-9]\d*)$/), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)]).transform(String);
const nullableInteger = integer.nullable();
const decimal = z.string().regex(/^\d+(\.\d+)?$/).nullable();
const timestamp = z.string().refine(value => Number.isFinite(Date.parse(value)), "Invalid UTC date");
const rangeSchema = z.object({ from: timestamp, to: timestamp, granularity: z.string().optional(), complete_day_count: z.number().int().nonnegative().optional(), expected_day_count: z.number().int().nonnegative().optional(), complete_hour_count: z.number().int().nonnegative().optional(), expected_hour_count: z.number().int().nonnegative().optional() });
const watermarkSchema = z.object({ through_ledger: integer, closed_at: timestamp, complete: z.boolean(), missing_ranges: z.array(z.unknown()).default([]), provisional_included: z.boolean().default(false) });
const baseShape = { range: rangeSchema, watermark: watermarkSchema };
const partitionShape = { count: nullableInteger, successful_count: nullableInteger, failed_count: nullableInteger };
const transactionShape = { transaction_count: nullableInteger, successful_transaction_count: nullableInteger, failed_transaction_count: nullableInteger };
const periodShape = { start: timestamp, end: timestamp, state: z.string(), complete_day_count: z.number().int().nonnegative(), expected_day_count: z.number().int().nonnegative(), partial_edge: z.boolean().optional() };
const typeId = z.string().regex(/^[a-z][a-z0-9_-]{0,99}$/);
const typeCountSchema = z.object({ id: typeId, ...partitionShape });
const hoursSchema = z.object({ ...baseShape, measure: z.enum(["operations", "transactions"]), timezone: z.literal("UTC"), include_failed: z.literal(true),
  cells: z.array(z.object({ observed_total_count: nullableInteger.optional(), observed_successful_count: nullableInteger.optional(), observed_failed_count: nullableInteger.optional(), weekday: z.number().int().min(1).max(7), hour: z.number().int().min(0).max(23), total_count: nullableInteger, successful_count: nullableInteger, failed_count: nullableInteger,
    complete_hour_count: z.number().int().nonnegative(), expected_hour_count: z.number().int().nonnegative(), mean_count_per_hour: decimal, state: z.string() })).length(168),
  summary: z.object({ observed_total_count: nullableInteger.optional(), observed_successful_count: nullableInteger.optional(), observed_failed_count: nullableInteger.optional(), total_count: nullableInteger, successful_count: nullableInteger, failed_count: nullableInteger, mean_per_hour: decimal }),
});
const feesSchema = z.object({ ...baseShape, basis: z.literal("transaction_fee_paid"), unit: z.literal("stroops"), include_failed: z.literal(true),
  intervals: z.array(z.object({ observed_count: nullableInteger.optional(), observed_fee_paid_stroops: nullableInteger.optional(), id: typeId, min_stroops: integer, max_stroops: nullableInteger, min_inclusive: z.boolean(), max_inclusive: z.boolean(), ...partitionShape, fee_paid_stroops: nullableInteger })).length(7),
  summary: z.object({ observed_transaction_count: nullableInteger.optional(), observed_fee_paid_stroops: nullableInteger.optional(), ...transactionShape, fee_paid_stroops: nullableInteger,
    quantiles: z.object({ scope: z.literal("period_transactions"), p50_stroops: nullableInteger, p90_stroops: nullableInteger, p95_stroops: nullableInteger, p99_stroops: nullableInteger }).nullish() }),
});
const sizeSchema = z.object({ ...baseShape, unit: z.literal("bytes"), representation: z.literal("ledger-close-meta-xdr"), compression: z.literal("none"), framing: z.literal("raw-unframed-xdr"),
  baseline: z.object({ baseline_complete: z.boolean(), baseline_cumulative_bytes: nullableInteger, origin_date: timestamp.optional() }),
  points: z.array(z.object({ ...periodShape, cumulative_bytes: nullableInteger, added_bytes: nullableInteger, ledger_count: nullableInteger })),
  summary: z.object({ end_cumulative_bytes: nullableInteger, added_bytes: nullableInteger, ledger_count: nullableInteger }),
});
const typesSchema = z.object({ ...baseShape, taxonomy: z.enum(["operation-family-v1", "single-operation-type-v1"]), counting_unit: z.literal("logical_transaction"), fee_bump_policy: z.literal("unwrap_inner_transaction_count_once"), include_failed: z.literal(true),
  types: z.array(z.object({ id: typeId, label: z.string().min(1).max(150), family: z.string().min(1).max(64).optional(), operation_codes: z.array(z.string()) })).min(1).max(100),
  points: z.array(z.object({ ...periodShape, ...transactionShape, operation_count: nullableInteger.optional(), by_type: z.array(typeCountSchema) })),
  summary: z.object({ ...transactionShape, operation_count: nullableInteger.optional(), by_type: z.array(typeCountSchema) }),
});
type Hours = z.infer<typeof hoursSchema> & { kind: "hours"; complete: boolean; observedOnly?: boolean };
type Fees = z.infer<typeof feesSchema> & { kind: "fees"; complete: boolean; observedOnly?: boolean };
type Size = z.infer<typeof sizeSchema> & { kind: "size"; complete: boolean; growthComplete: boolean };
type Types = z.infer<typeof typesSchema> & { kind: "types"; complete: boolean };
export type AnalyticsAggregate = Hours | Fees | Size | Types;
export type AggregateId = "network/activity-hours" | "fees/distribution" | "ledgers/history-size" | "transactions/types";
export type TransactionTypesTaxonomy = "operation-family-v1" | "single-operation-type-v1";
export const transactionTypesTaxonomy = (value?: string | null): TransactionTypesTaxonomy =>
  value === "single-operation-type-v1" ? "single-operation-type-v1" : "operation-family-v1";

export function analyticsAggregatePath(id: string, range: Pick<AnalyticsRange, "from" | "to" | "granularity">, measure = "operations") {
  const params = new URLSearchParams({ from: range.from, to: dayOffset(range.to, 1) });
  if (id === "network/activity-hours") { params.set("measure", measure === "transactions" ? measure : "operations"); params.set("timezone", "UTC"); }
  else if (id === "fees/distribution") params.set("basis", "transaction_fee_paid");
  else if (id === "ledgers/history-size") { params.set("granularity", range.granularity); params.set("representation", "ledger-close-meta-xdr"); }
  else if (id === "transactions/types") { params.set("granularity", range.granularity); params.set("taxonomy", transactionTypesTaxonomy(measure)); }
  else throw new Error("Unknown analytical metric.");
  if (id !== "ledgers/history-size") params.set("include_failed", "true");
  return `/statistics/${id}?${params}`;
}

function check(condition: unknown, title: string): asserts condition {
  if (!condition) throw new Error(title.startsWith("Fee distribution") ? "Fee distribution is temporarily unavailable because its counts and paid fees do not reconcile with the fee ranges." : `${title} does not reconcile. This chart is unavailable until its analytical data is corrected.`);
}
const partition = (total: string | null, success: string | null, failed: string | null, title: string) => check(total !== null && sum([success, failed]) === total, title);
const completePeriod = (p: { state: string; complete_day_count: number; expected_day_count: number }) => p.state === "complete" && p.expected_day_count > 0 && p.complete_day_count === p.expected_day_count;
const suppressTransactions = <T extends { transaction_count: string | null; successful_transaction_count: string | null; failed_transaction_count: string | null; operation_count?: string | null }>(p: T): T => ({ ...p, transaction_count: null, successful_transaction_count: null, failed_transaction_count: null, ...(p.operation_count !== undefined ? { operation_count: null } : {}) });
// An exact day boundary has no fractional seconds. Date.parse alone truncates sub-millisecond values.
const wholeSecondInstant = z.iso.datetime({ offset: true }).refine(value => !/\.\d*[1-9]/.test(value));
function readDayBoundary(value: string): number | null {
  return parseUtcDay(value) ?? (wholeSecondInstant.safeParse(value).success ? Date.parse(value) : null);
}
function metadata(data: { range: z.infer<typeof rangeSchema>; watermark: z.infer<typeof watermarkSchema> }, expected?: Pick<AnalyticsRange, "from" | "to">) {
  const { range, watermark } = data;
  if (expected) {
    const from = parseUtcDay(expected.from), lastDay = parseUtcDay(expected.to);
    if (from === null || lastDay === null || readDayBoundary(range.from) !== from || readDayBoundary(range.to) !== lastDay + UTC_DAY_MS)
      throw new Error("The analytical response does not match the selected date range.");
  }
  check(Date.parse(range.from) < Date.parse(range.to), "Analytical date range");
  return watermark.complete && !watermark.provisional_included && !watermark.missing_ranges.length &&
    (range.expected_day_count === undefined || range.complete_day_count === range.expected_day_count) &&
    (range.expected_hour_count === undefined || range.complete_hour_count === range.expected_hour_count);
}
function checkPeriods(points: { start: string; end: string }[], range: z.infer<typeof rangeSchema>) {
  let end = range.from;
  for (const point of points) {
    check(Date.parse(point.start) >= Date.parse(end) && Date.parse(point.end) > Date.parse(point.start) && Date.parse(point.end) <= Date.parse(range.to), "Analytical time intervals");
    end = point.end;
  }
}

/** Validate public responses before any chart can present them as live data. */
export function parseAnalyticsAggregate(id: string, raw: unknown, expected?: Pick<AnalyticsRange, "from" | "to">): AnalyticsAggregate {
  try {
    if (id === "network/activity-hours") {
      const data = hoursSchema.parse(raw), complete = metadata(data, expected);
      check(new Set(data.cells.map(cell => cell.weekday + ":" + cell.hour)).size === 168, "Hourly activity");
      const cells = data.cells.sort((a, b) => a.weekday - b.weekday || a.hour - b.hour).map(cell => {
        if (!cell.expected_hour_count || cell.state !== "complete" || cell.complete_hour_count !== cell.expected_hour_count)
          return { ...cell, total_count: null, successful_count: null, failed_count: null, mean_count_per_hour: null };
        partition(cell.total_count, cell.successful_count, cell.failed_count, "Hourly activity");
        check(cell.mean_count_per_hour !== null && Math.abs(Number(cell.mean_count_per_hour) - Number(cell.total_count) / cell.complete_hour_count) <= .011, "Hourly activity exposure");
        return cell;
      });
      if (complete) {
        const covered = cells.filter(cell => cell.expected_hour_count > 0);
        check(sum(covered.map(cell => cell.total_count)) === data.summary.total_count, "Hourly activity total");
        check(sum(covered.map(cell => cell.successful_count)) === data.summary.successful_count && sum(covered.map(cell => cell.failed_count)) === data.summary.failed_count, "Hourly activity outcomes");
      }
      return { ...data, kind: "hours", complete, cells, summary: complete ? data.summary : { ...data.summary, total_count: null, successful_count: null, failed_count: null, mean_per_hour: null } };
    }
    if (id === "fees/distribution") {
      const data = feesSchema.parse(raw), complete = metadata(data, expected);
      const bounds = ["100", "1000", "10000", "100000", "1000000", "10000000", null];
      data.intervals.forEach((band, i) => {
        check(band.min_stroops === (i ? bounds[i - 1] : "0") && band.max_stroops === bounds[i] && band.min_inclusive === (i === 0) && band.max_inclusive === (i !== 6), "Fee distribution bounds");
        if (!complete) return;
        partition(band.count, band.successful_count, band.failed_count, "Fee distribution counts");
        check(band.fee_paid_stroops !== null, "Fee distribution paid total");
        check(feeBandPaidReconciles(band, band.count!, band.fee_paid_stroops), "Fee distribution paid ranges");
      });
      if (complete) {
        check(sum(data.intervals.map(band => band.count)) === data.summary.transaction_count && sum(data.intervals.map(band => band.fee_paid_stroops)) === data.summary.fee_paid_stroops, "Fee distribution summary");
        check(sum(data.intervals.map(band => band.successful_count)) === data.summary.successful_transaction_count && sum(data.intervals.map(band => band.failed_count)) === data.summary.failed_transaction_count, "Fee distribution outcomes");
      }
      return { ...data, kind: "fees", complete,
        intervals: complete ? data.intervals : data.intervals.map(band => ({ ...band, count: null, successful_count: null, failed_count: null, fee_paid_stroops: null })),
        summary: complete ? data.summary : { ...suppressTransactions(data.summary), fee_paid_stroops: null, quantiles: undefined } };
    }
    if (id === "ledgers/history-size") {
      const data = sizeSchema.parse(raw), growthComplete = metadata(data, expected), complete = growthComplete && data.baseline.baseline_complete;
      checkPeriods(data.points, data.range);
      let cumulative = data.baseline.baseline_complete ? data.baseline.baseline_cumulative_bytes : null;
      let end = data.range.from;
      const points = data.points.map(point => {
        if (!completePeriod(point)) { cumulative = null; end = point.end; return { ...point, cumulative_bytes: null, added_bytes: null, ledger_count: null }; }
        if (Date.parse(point.start) !== Date.parse(end)) cumulative = null;
        if (cumulative !== null) check(sum([cumulative, point.added_bytes]) === point.cumulative_bytes, "Blockchain size cumulative bytes");
        const safe = { ...point, cumulative_bytes: cumulative === null ? null : point.cumulative_bytes };
        cumulative = safe.cumulative_bytes; end = point.end;
        return safe;
      });
      if (growthComplete) {
        check(points.length && Date.parse(points[0].start) === Date.parse(data.range.from) && Date.parse(end) === Date.parse(data.range.to), "Blockchain size coverage");
        for (let i = 1; i < points.length; i++) check(Date.parse(points[i - 1].end) === Date.parse(points[i].start), "Blockchain size coverage");
        check(sum(points.map(point => point.added_bytes)) === data.summary.added_bytes && sum(points.map(point => point.ledger_count)) === data.summary.ledger_count, "Blockchain size summary");
      }
      if (complete) check(cumulative !== null && cumulative === data.summary.end_cumulative_bytes, "Blockchain size cumulative total");
      return { ...data, kind: "size", complete, growthComplete, points, summary: {
        end_cumulative_bytes: complete ? data.summary.end_cumulative_bytes : null,
        added_bytes: growthComplete ? data.summary.added_bytes : null,
        ledger_count: growthComplete ? data.summary.ledger_count : null,
      } };
    }
    if (id === "transactions/types") {
      const data = typesSchema.parse(raw), complete = metadata(data, expected);
      checkPeriods(data.points, data.range);
      const ids = new Set(data.types.map(type => type.id));
      check(ids.size === data.types.length, "Transaction type identities");
      const validateCounts = (point: typeof data.summary) => {
        check(point.by_type.length === ids.size && new Set(point.by_type.map(type => type.id)).size === ids.size && point.by_type.every(type => ids.has(type.id)), "Transaction type coverage");
        for (const type of point.by_type) partition(type.count, type.successful_count, type.failed_count, "Transaction type outcomes");
        partition(point.transaction_count, point.successful_transaction_count, point.failed_transaction_count, "Transaction outcomes");
        check(sum(point.by_type.map(type => type.count)) === point.transaction_count && sum(point.by_type.map(type => type.successful_count)) === point.successful_transaction_count && sum(point.by_type.map(type => type.failed_count)) === point.failed_transaction_count, "Transaction type partition");
      };
      const points = data.points.map(point => {
        if (completePeriod(point)) { validateCounts(point); return point; }
        return { ...suppressTransactions(point), by_type: data.types.map(type => ({ id: type.id, count: null, successful_count: null, failed_count: null })) };
      });
      if (complete) {
        validateCounts(data.summary);
        check(points.length && Date.parse(points[0].start) === Date.parse(data.range.from) && Date.parse(points.at(-1)!.end) === Date.parse(data.range.to), "Transaction type date coverage");
        for (let i = 1; i < points.length; i++) check(Date.parse(points[i - 1].end) === Date.parse(points[i].start), "Transaction type date coverage");
        const transactionCounts = ["transaction_count", "successful_transaction_count", "failed_transaction_count"] as const;
        check(transactionCounts.every(key => sum(points.map(point => point[key])) === data.summary[key]), "Transaction type summary");
        if (data.summary.operation_count !== undefined) check(sum(points.map(point => point.operation_count)) === data.summary.operation_count, "Transaction operation summary");
        const typeCounts = ["count", "successful_count", "failed_count"] as const;
        for (const type of data.summary.by_type) {
          const periods = points.map(point => point.by_type.find(row => row.id === type.id));
          check(typeCounts.every(key => sum(periods.map(row => row?.[key])) === type[key]), "Transaction type period totals");
        }
      }
      return { ...data, kind: "types", complete, points, summary: complete ? data.summary : { ...suppressTransactions(data.summary), by_type: data.types.map(type => ({ id: type.id, count: null, successful_count: null, failed_count: null })) } };
    }
    throw new Error("Unknown analytical metric.");
  } catch (error) {
    if (error instanceof z.ZodError) throw new Error("The analytical response has an unsupported format. Please try again after the data service is updated.");
    throw error;
  }
}

export function formatExactCount(value: string | null | undefined) {
  return value == null ? "—" : BigInt(value).toLocaleString("en-GB");
}
/** Growth does not require a genesis baseline; unavailable cumulative views fall back to it. */
export function historySizeView(data: Size, requested?: string | null): "added" | "cumulative" {
  return requested === "added" || !data.points.some(point => point.cumulative_bytes !== null) || (requested !== "cumulative" && data.points.filter(point => point.added_bytes !== null).length > data.points.filter(point => point.cumulative_bytes !== null).length) ? "added" : "cumulative";
}
export function formatCountPercentage(part: string | null | undefined, total: string | null | undefined) {
  if (part == null || total == null || total === "0") return "—";
  const denominator = BigInt(total);
  const hundredths = (BigInt(part) * BigInt(10000) + denominator / BigInt(2)) / denominator;
  return (Number(hundredths) / 100).toFixed(2) + "%";
}
export function formatHistoryBytes(value: string | null | undefined, maximumFractionDigits = 2) {
  if (value == null) return "—";
  const bytes = BigInt(value), unit = bytes >= BigInt(1e12) ? 1e12 : bytes >= BigInt(1e9) ? 1e9 : bytes >= BigInt(1e6) ? 1e6 : 1;
  return (Number(value) / unit).toLocaleString("en-GB", { maximumFractionDigits }) + (unit === 1e12 ? " TB" : unit === 1e9 ? " GB" : unit === 1e6 ? " MB" : " B");
}

type CountedType = { totalCount: string | null; originalIndex: number };
/** Whether a type has counted transactions. An uncounted type is neither active nor inactive. */
export const hasTransactions = (type: Pick<CountedType, "totalCount">) => type.totalCount !== null && BigInt(type.totalCount) > BigInt(0);
/** Largest count first, the source's order on a tie; uncounted types last. */
function byLargestCount(a: CountedType, b: CountedType) {
  if (a.totalCount === null || b.totalCount === null) return a.totalCount === b.totalCount ? a.originalIndex - b.originalIndex : a.totalCount === null ? 1 : -1;
  const diff = BigInt(b.totalCount) - BigInt(a.totalCount);
  return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : a.originalIndex - b.originalIndex;
}

/**
 * Each type with its count for the range. A complete range has the source's own
 * total. An incomplete one has only its complete periods added up, and a type
 * that no complete period reports is unknown (`null`), never zero.
 */
export function orderTransactionTypes(data: Types) {
  const withTotals = data.types.map((type, index) => {
    const summaryCount = data.summary.by_type.find(row => row.id === type.id)?.count ?? null;
    const observed = data.points.flatMap(point => {
      const pointCount = point.by_type.find(row => row.id === type.id)?.count;
      return pointCount == null ? [] : [BigInt(pointCount)];
    });
    const totalCount = summaryCount ?? (observed.length ? observed.reduce((acc, count) => acc + count, BigInt(0)).toString() : null);
    return { ...type, originalIndex: index, totalCount };
  });
  if (data.taxonomy !== "single-operation-type-v1") return withTotals;
  return [...withTotals].sort(byLargestCount);
}

/**
 * The type with the most counted transactions, whatever order the list is in:
 * families keep the source's order, so the first one is not the largest. The
 * earliest in the source's order wins a tie; null when no type has any.
 */
export function largestTransactionType<T extends CountedType>(types: readonly T[]): T | null {
  return types.filter(hasTransactions).reduce<T | null>((largest, type) => (largest === null || byLargestCount(type, largest) < 0 ? type : largest), null);
}

export function toggleExactOperationType(allIds: readonly string[], requestedIds: readonly string[] | undefined, clickedId: string): string | null {
  if (!allIds.includes(clickedId)) return requestedIds?.length ? requestedIds.join(",") : null;
  if (!requestedIds?.length) return clickedId;
  const active = new Set(requestedIds);
  if (active.has(clickedId)) active.delete(clickedId);
  else active.add(clickedId);
  if (active.size === 0 || active.size === allIds.length) return null;
  return allIds.filter(id => active.has(id)).join(",");
}
