import type { EvidenceOperation } from "./transaction-evidence";

export function activityPeriodStart(observedAt: number, days: number) {
  if (!Number.isFinite(observedAt) || observedAt <= 0)
    throw new Error("A valid activity observation time is required.");
  const span = [30, 90, 365].includes(days) ? days : 90;
  return Math.floor(observedAt / 86400000) * 86400000 - (span - 1) * 86400000;
}
export function activityPeriodNeedsMore(oldest: number | null, observedAt: number, days: number, hasMore: boolean) {
  return hasMore && (oldest === null || !Number.isFinite(oldest) || oldest >= activityPeriodStart(observedAt, days));
}

export interface AccountActivityDay {
  key: string;
  timestamp: number;
  count: number | null;
  state: "unknown" | "partial" | "complete" | "open";
}
export interface AccountActivityOptions {
  observedAt: number;
  days: number;
  hasMore: boolean;
  sourceComplete: boolean;
  atHead?: boolean;
}
export function accountActivity(
  rows: EvidenceOperation[],
  options: AccountActivityOptions,
) {
  const dayMs = 86400000,
    hourMs = 3600000,
    { observedAt } = options;
  if (!Number.isFinite(observedAt) || observedAt <= 0)
    throw new Error("A valid activity observation time is required.");
  const valid = mergeAccountOperations([rows], Number.POSITIVE_INFINITY).filter((r) => {
    const at = Date.parse(String(r.created_at));
    return Number.isFinite(at) && at <= observedAt;
  });
  const timestamps = valid.map((r) => Date.parse(String(r.created_at)));
  const daily = new Map<number, number>(), hourlyCounts = new Map<number, number>();
  let oldest: number | null = null, newest: number | null = null;
  for (const at of timestamps) {
    oldest = oldest === null ? at : Math.min(oldest, at);
    newest = newest === null ? at : Math.max(newest, at);
    const day = Math.floor(at / dayMs) * dayMs, hour = Math.floor(at / hourMs) * hourMs;
    daily.set(day, (daily.get(day) ?? 0) + 1);
    hourlyCounts.set(hour, (hourlyCounts.get(hour) ?? 0) + 1);
  }
  const fromOrigin = !options.hasMore && options.sourceComplete;
  const atHead = options.atHead !== false;
  const through = atHead ? observedAt : newest;
  const bucket = (
    timestamp: number,
    step: number,
    hourly = false,
  ): AccountActivityDay => {
    const counts = (hourly ? hourlyCounts : daily).get(timestamp) ?? 0;
    const knownStart = fromOrigin || (oldest !== null && timestamp > oldest);
    const knownEnd = through !== null && timestamp < through;
    const established = options.sourceComplete && knownStart && knownEnd;
    const state =
      established && timestamp + step <= through!
        ? "complete"
        : counts > 0 || established
          ? "partial"
          : "unknown";
    return {
      key: new Date(timestamp).toISOString().slice(0, hourly ? 13 : 10),
      timestamp,
      count: state === "unknown" ? null : counts,
      state,
    };
  };
  const span = [30, 90, 365].includes(options.days) ? options.days : 90;
  const start = activityPeriodStart(observedAt, span);
  const days = Array.from({ length: span }, (_, i) =>
    bucket(start + i * dayMs, dayMs),
  );
  const hour = Math.floor(observedAt / hourMs) * hourMs;
  const hours = Array.from({ length: 48 }, (_, i) =>
    bucket(hour - (47 - i) * hourMs, hourMs, true),
  );
  const selected = valid.filter(
    (r) => Date.parse(String(r.created_at)) >= days[0].timestamp,
  );
  return {
    days,
    hours,
    oldest,
    operations: selected.length,
    transactions: new Set(selected.map((r) => r.transaction_hash)).size,
    activeDays: days.filter((d) => d.count !== null && d.count > 0).length,
    successRate: selected.length
      ? (selected.filter((r) => r.transaction_successful).length /
          selected.length) *
        100
      : null,
  };
}
export function mergeAccountOperations(
  pages: EvidenceOperation[][],
  limit = 1000,
) {
  const unique = new Map<string, EvidenceOperation>();
  for (const row of pages.flat())
    if (!unique.has(row.id)) unique.set(row.id, row);
  return [...unique.values()]
    .sort((a, b) => {
      if (/^\d+$/.test(a.id) && /^\d+$/.test(b.id))
        return BigInt(a.id) > BigInt(b.id)
          ? -1
          : BigInt(a.id) < BigInt(b.id)
            ? 1
            : 0;
      return (
        Date.parse(String(b.created_at)) - Date.parse(String(a.created_at))
      );
    })
    .slice(0, limit);
}

const DAY_MS = 86400000;
const activityCountKeys = ["operation_count", "successful_operation_count", "failed_operation_count", "transaction_count"] as const;
type ActivityCounts = Record<typeof activityCountKeys[number], number | null>;
export interface ActivityAggregateResponse {
  account_id: string;
  network: "stellar-mainnet";
  definition_version: "account-operations-v1";
  range: { from: string; to: string; timezone: "UTC"; granularity: "day"; include_failed: true };
  snapshot: { ledger: number; closed_at: string; computed_at: string };
  coverage: { status: "complete" | "partial" | "unavailable"; gaps: { from: string; to: string; reason: string }[] };
  summary: ActivityCounts & { active_day_count: number | null };
  buckets: (ActivityCounts & { date: string; state: "complete" | "open" | "partial" | "unavailable" })[];
}
export interface AccountActivityChartModel {
  days: AccountActivityDay[];
  operations: number | null;
  activeDays: number | null;
  successRate: number | null;
}
function utcDay(value: string) {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + "T00:00:00Z") : NaN;
  if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== value)
    throw new Error("Choose a valid UTC date for activity.");
  return at;
}
export function activityAggregatePath(id: string, observedAt: number, days: number): string | null {
  if (!Number.isFinite(observedAt) || observedAt <= 0) return null;
  const from = new Date(activityPeriodStart(observedAt, days)).toISOString().slice(0, 10);
  const to = new Date(Math.floor(observedAt / DAY_MS) * DAY_MS + DAY_MS).toISOString().slice(0, 10);
  return "/accounts/" + encodeURIComponent(id) + "/activity?" + new URLSearchParams({ from, to, granularity: "day", include_failed: "true" });
}
export const ACCOUNT_ACTIVITY_PAGE_SIZE = 200;

export function activityOperationsPath(id: string, cursor = "", day = "", throughLedger = "") {
  const params = new URLSearchParams({ limit: String(ACCOUNT_ACTIVITY_PAGE_SIZE), order: "desc", include_failed: "true" });
  if (cursor) params.set("cursor", cursor);
  if (day) {
    const start = utcDay(day);
    params.set("from", day);
    params.set("to", new Date(start + DAY_MS).toISOString().slice(0, 10));
    if (throughLedger) {
      if (!/^\d+$/.test(throughLedger) || !Number.isSafeInteger(Number(throughLedger)) || Number(throughLedger) <= 0)
        throw new Error("The activity snapshot ledger is invalid. Select the day again.");
      params.set("through_ledger", throughLedger);
    }
  }
  return "/accounts/" + encodeURIComponent(id) + "/operations?" + params;
}

/** Validate identity, coverage and reconciliation before turning public aggregates into chart data. */
export function parseActivityAggregate(value: unknown, expected: { accountId: string; from: string; to: string }) {
  try {
    const data = value as ActivityAggregateResponse;
    const check = (condition: unknown) => { if (!condition) throw new Error("Invalid aggregate"); };
    const count = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
    const from = utcDay(expected.from), to = utcDay(expected.to), length = (to - from) / DAY_MS;
    check(length >= 1 && length <= 365 && Number.isInteger(length));
    check(data.account_id === expected.accountId && data.network === "stellar-mainnet" && data.definition_version === "account-operations-v1");
    check(data.range.from === expected.from && data.range.to === expected.to && data.range.timezone === "UTC" && data.range.granularity === "day" && data.range.include_failed === true);
    const closedAt = Date.parse(data.snapshot.closed_at), computedAt = Date.parse(data.snapshot.computed_at);
    check(count(data.snapshot.ledger) && data.snapshot.ledger > 0 && Number.isFinite(closedAt) && Number.isFinite(computedAt) && closedAt <= computedAt);
    check(["complete", "partial", "unavailable"].includes(data.coverage.status) && Array.isArray(data.coverage.gaps));
    for (const gap of data.coverage.gaps) check(Number.isFinite(Date.parse(gap.from)) && Date.parse(gap.to) > Date.parse(gap.from) && typeof gap.reason === "string");
    check(Array.isArray(data.buckets) && data.buckets.length === length);
    const totals = { operation_count: 0, successful_operation_count: 0, failed_operation_count: 0, transaction_count: 0, active_day_count: 0 };
    let missing = false;
    const days: AccountActivityDay[] = data.buckets.map((bucket, i) => {
      const timestamp = from + i * DAY_MS;
      check(bucket.date === new Date(timestamp).toISOString().slice(0, 10));
      check(["complete", "open", "partial", "unavailable"].includes(bucket.state));
      const known = bucket.state === "complete" || bucket.state === "open";
      if (known) {
        for (const key of activityCountKeys) { check(count(bucket[key])); totals[key] += bucket[key]!; check(count(totals[key])); }
        check(bucket.successful_operation_count! + bucket.failed_operation_count! === bucket.operation_count);
        check(bucket.transaction_count! <= bucket.operation_count!);
        if (bucket.state === "open") check(bucket.date === new Date(closedAt).toISOString().slice(0, 10) && i === length - 1);
        else check(timestamp + DAY_MS <= closedAt);
        if (bucket.operation_count! > 0) totals.active_day_count++;
      } else {
        missing = true;
        for (const key of activityCountKeys) check(bucket[key] === null);
      }
      return { key: bucket.date, timestamp, count: bucket.operation_count, state: known ? bucket.state as "complete" | "open" : "unknown" };
    });
    const complete = data.coverage.status === "complete";
    check(!complete || (!missing && data.coverage.gaps.length === 0));
    for (const key of [...activityCountKeys, "active_day_count"] as const)
      check(complete ? count(data.summary[key]) && data.summary[key] === totals[key] : data.summary[key] === null);
    const model: AccountActivityChartModel = {
      days,
      operations: data.summary.operation_count,
      activeDays: data.summary.active_day_count,
      successRate: data.summary.operation_count ? data.summary.successful_operation_count! / data.summary.operation_count * 100 : null,
    };
    return { model, summary: data.summary, snapshot: data.snapshot, coverage: data.coverage, range: data.range };
  } catch {
    throw new Error("The activity response could not be verified. Please retry.");
  }
}
