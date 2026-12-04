import type { EvidenceOperation } from "./transaction-evidence";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { parseUtcDay, UTC_DAY_MS } from "./utc-day";

const ACCEPTED_ORION_NETWORKS = new Set<string>([
  EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id,
  "stellar-mainnet",
]);

function activityPeriodStart(observedAt: number, days: number) {
  const span = [30, 90, 365].includes(days) ? days : 90;
  return Math.floor(observedAt / UTC_DAY_MS) * UTC_DAY_MS - (span - 1) * UTC_DAY_MS;
}

export interface AccountActivityDay {
  key: string;
  timestamp: number;
  count: number | null;
  state: "unknown" | "complete" | "open";
}
export function mergeAccountOperations(pages: EvidenceOperation[][]) {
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
    });
}

const activityCountKeys = ["operation_count", "successful_operation_count", "failed_operation_count", "transaction_count"] as const;
type ActivityCounts = Record<typeof activityCountKeys[number], number | null>;
export interface ActivityAggregateResponse {
  account_id: string;
  network: "stellar-mainnet" | "pubnet" | "testnet" | "futurenet";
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
function requireActivityDay(value: string) {
  const at = parseUtcDay(value);
  if (at === null) throw new Error("Choose a valid UTC date for activity.");
  return at;
}
export function activityAggregatePath(id: string, observedAt: number, days: number): string | null {
  if (!Number.isFinite(observedAt) || observedAt <= 0) return null;
  const from = new Date(activityPeriodStart(observedAt, days)).toISOString().slice(0, 10);
  const to = new Date(Math.floor(observedAt / UTC_DAY_MS) * UTC_DAY_MS + UTC_DAY_MS).toISOString().slice(0, 10);
  return "/accounts/" + encodeURIComponent(id) + "/activity?" + new URLSearchParams({ from, to, granularity: "day", include_failed: "true" });
}
export const ACCOUNT_ACTIVITY_PAGE_SIZE = 200;

export function activityOperationsPath(id: string, cursor = "", day = "", throughLedger = "") {
  const params = new URLSearchParams({ limit: String(ACCOUNT_ACTIVITY_PAGE_SIZE), order: "desc", include_failed: "true" });
  if (cursor) params.set("cursor", cursor);
  if (day) {
    const start = requireActivityDay(day);
    params.set("from", day);
    params.set("to", new Date(start + UTC_DAY_MS).toISOString().slice(0, 10));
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
    const from = requireActivityDay(expected.from), to = requireActivityDay(expected.to), length = (to - from) / UTC_DAY_MS;
    check(length >= 1 && length <= 365 && Number.isInteger(length));
    // Accept Orion's canonical network name (pubnet/testnet/futurenet) as well as legacy stellar-mainnet.
    check(data.account_id === expected.accountId && ACCEPTED_ORION_NETWORKS.has(data.network) && data.definition_version === "account-operations-v1");
    check(data.range.from === expected.from && data.range.to === expected.to && data.range.timezone === "UTC" && data.range.granularity === "day" && data.range.include_failed === true);
    const closedAt = Date.parse(data.snapshot.closed_at), computedAt = Date.parse(data.snapshot.computed_at);
    check(count(data.snapshot.ledger) && data.snapshot.ledger > 0 && Number.isFinite(closedAt) && Number.isFinite(computedAt) && closedAt <= computedAt);
    check(["complete", "partial", "unavailable"].includes(data.coverage.status) && Array.isArray(data.coverage.gaps));
    for (const gap of data.coverage.gaps) check(Number.isFinite(Date.parse(gap.from)) && Date.parse(gap.to) > Date.parse(gap.from) && typeof gap.reason === "string");
    check(Array.isArray(data.buckets) && data.buckets.length === length);
    const totals = { operation_count: 0, successful_operation_count: 0, failed_operation_count: 0, transaction_count: 0, active_day_count: 0 };
    let missing = false;
    const days: AccountActivityDay[] = data.buckets.map((bucket, i) => {
      const timestamp = from + i * UTC_DAY_MS;
      check(bucket.date === new Date(timestamp).toISOString().slice(0, 10));
      check(["complete", "open", "partial", "unavailable"].includes(bucket.state));
      const known = bucket.state === "complete" || bucket.state === "open";
      if (known) {
        for (const key of activityCountKeys) { check(count(bucket[key])); totals[key] += bucket[key]!; check(count(totals[key])); }
        check(bucket.successful_operation_count! + bucket.failed_operation_count! === bucket.operation_count);
        check(bucket.transaction_count! <= bucket.operation_count!);
        if (bucket.state === "open") check(bucket.date === new Date(closedAt).toISOString().slice(0, 10) && i === length - 1);
        else check(timestamp + UTC_DAY_MS <= closedAt);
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
