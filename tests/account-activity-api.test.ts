import { test } from "node:test";
import assert from "node:assert/strict";
import * as activity from "../src/lib/account-activity";
import { nextRecordPath } from "../src/lib/infinite-records";

const id = "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5";
const request = { accountId: id, from: "2026-11-01", to: "2026-11-04" };
type Aggregate = activity.ActivityAggregateResponse;
function response(): Aggregate {
  return {
    account_id: id, network: "stellar-mainnet", definition_version: "account-operations-v1",
    range: { from: request.from, to: request.to, timezone: "UTC", granularity: "day", include_failed: true },
    snapshot: { ledger: 65291060, closed_at: "2026-11-03T21:27:54Z", computed_at: "2026-11-03T21:27:55Z" },
    coverage: { status: "complete", gaps: [] },
    summary: { operation_count: 165, successful_operation_count: 162, failed_operation_count: 3, transaction_count: 140, active_day_count: 2 },
    buckets: [
      { date: "2026-11-01", state: "complete", operation_count: 120, successful_operation_count: 118, failed_operation_count: 2, transaction_count: 100 },
      { date: "2026-11-02", state: "complete", operation_count: 0, successful_operation_count: 0, failed_operation_count: 0, transaction_count: 0 },
      { date: "2026-11-03", state: "open", operation_count: 45, successful_operation_count: 44, failed_operation_count: 1, transaction_count: 40 },
    ],
  };
}
function parse(value: unknown) {
  assert.equal(typeof activity.parseActivityAggregate, "function", "An aggregate adapter must replace raw chart backfill");
  return activity.parseActivityAggregate(value, request);
}
test("activity aggregate preserves counts, zero days and today's open state", () => {
  const result = parse(response());
  assert.equal(result.model.operations, 165);
  assert.equal(result.model.activeDays, 2);
  assert.equal(result.model.successRate!.toFixed(1), "98.2");
  assert.equal(result.model.days[1].count, 0);
  assert.equal(result.model.days[2].state, "open");
  assert.equal(result.snapshot.ledger, 65291060);
});
test("incomplete activity buckets stay gaps and suppress full-period counters", () => {
  const value = response();
  value.coverage = { status: "partial", gaps: [{ from: "2026-11-02T00:00:00Z", to: "2026-11-03T00:00:00Z", reason: "aggregation_not_backfilled" }] };
  value.buckets[1] = { date: "2026-11-02", state: "partial", operation_count: null, successful_operation_count: null, failed_operation_count: null, transaction_count: null };
  value.summary = { operation_count: null, successful_operation_count: null, failed_operation_count: null, transaction_count: null, active_day_count: null };
  const result = parse(value);
  assert.equal(result.model.days[1].count, null);
  assert.equal(result.model.operations, null);
  assert.equal(result.model.activeDays, null);
  assert.equal(result.model.successRate, null);
  assert.equal(result.model.days[0].count, 120);
});
test("zero aggregate activity has no success rate", () => {
  const value = response();
  for (const row of value.buckets) for (const key of ["operation_count", "successful_operation_count", "failed_operation_count", "transaction_count"] as const) row[key] = 0;
  for (const key of Object.keys(value.summary) as (keyof typeof value.summary)[]) value.summary[key] = 0;
  assert.equal(parse(value).model.successRate, null);
});
test("malformed, unsafe or inconsistent aggregates cannot become plausible chart totals", () => {
  for (const mutate of [
    (v: Aggregate) => { v.summary.operation_count = v.summary.operation_count! + 1; },
    (v: Aggregate) => { v.buckets[0].operation_count = Number.MAX_SAFE_INTEGER + 1; },
    (v: Aggregate) => { v.buckets[0].date = "2026-10-31"; },
    (v: Aggregate) => { v.range.from = "2026-10-01"; },
    (v: Aggregate) => { v.account_id = "another"; },
    (v: Aggregate) => { v.buckets[1].operation_count = null; },
    (v: Aggregate) => { v.buckets[0].state = "open"; },
    (v: Aggregate) => { v.buckets.pop(); },
  ]) { const value = response(); mutate(value); assert.throws(() => parse(value)); }
});
test("activity request ranges align UTC midnight, including leap days", () => {
  assert.equal(typeof activity.activityAggregatePath, "function");
  const path = activity.activityAggregatePath(id, Date.parse("2026-11-03T23:59:59Z"), 30)!;
  assert.equal(new URL(path, "https://local.invalid").searchParams.get("from"), "2026-10-05");
  assert.equal(new URL(path, "https://local.invalid").searchParams.get("to"), "2026-11-04");
  const annual = new URL(activity.activityAggregatePath(id, Date.parse("2026-11-03T21:00:00Z"), 365)!, "https://local.invalid");
  assert.equal(annual.searchParams.get("from"), "2025-11-04");
  assert.match(activity.activityAggregatePath(id, Date.parse("2024-02-29T00:01:00Z"), 30)!, /to=2024-03-01/);
  assert.equal(activity.activityAggregatePath(id, 0, 365), null);
});
test("day drilldowns use server dates and the chart snapshot across cursor pages", () => {
  assert.equal(typeof activity.activityOperationsPath, "function");
  const path = activity.activityOperationsPath(id, "", "2024-02-29", "65291060");
  const url = new URL(path, "https://local.invalid");
  assert.equal(url.searchParams.get("from"), "2024-02-29");
  assert.equal(url.searchParams.get("to"), "2024-03-01");
  assert.equal(url.searchParams.get("through_ledger"), "65291060");
  const next = nextRecordPath(path, { has_more: true, _embedded: { records: [{ id: "9007199254740993" }] } });
  const continuation = new URL(next!, "https://local.invalid");
  assert.equal(continuation.searchParams.get("from"), "2024-02-29");
  assert.equal(continuation.searchParams.get("through_ledger"), "65291060");
  assert.equal(continuation.searchParams.get("cursor"), "9007199254740993");
  assert.throws(() => activity.activityOperationsPath(id, "", "2026-02-30", "65291060"));
  assert.throws(() => activity.activityOperationsPath(id, "", "2026-11-01", "garbage"));
});
test("activity aggregate accepts Orion canonical pubnet network and rejects wrong-network payloads", () => {
  const valid = response();
  valid.network = "pubnet";
  assert.equal(parse(valid).model.operations, 165);
  for (const wrong of ["testnet", "futurenet", "unknown"]) {
    const bad = { ...response(), network: wrong };
    assert.throws(() => parse(bad), /could not be verified/);
  }
});
