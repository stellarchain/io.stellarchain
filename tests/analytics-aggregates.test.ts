import { test } from "node:test";
import assert from "node:assert/strict";
import * as aggregates from "../src/lib/analytics-aggregates";
import { parseRange } from "../src/lib/analytics-model";

// Small coherent contract examples; never used as frontend fallback data.
const base = () => ({
  range: { from: "2026-11-02T00:00:00Z", to: "2026-11-03T00:00:00Z", complete_day_count: 1, expected_day_count: 1 },
  watermark: { through_ledger: 65300000, closed_at: "2026-11-03T00:00:00Z", complete: true, missing_ranges: [], provisional_included: false },
});
const hours = () => ({ ...base(), measure: "operations", timezone: "UTC", include_failed: true,
  range: { ...base().range, complete_hour_count: 24, expected_hour_count: 24 },
  cells: Array.from({ length: 168 }, (_, i) => ({ weekday: Math.floor(i / 24) + 1, hour: i % 24,
    total_count: i < 24 ? 30 : null, successful_count: i < 24 ? 20 : null, failed_count: i < 24 ? 10 : null,
    complete_hour_count: i < 24 ? 1 : 0, expected_hour_count: i < 24 ? 1 : 0,
    mean_count_per_hour: i < 24 ? "30.00" : null, state: i < 24 ? "complete" : "missing" })),
  summary: { total_count: 720, successful_count: 480, failed_count: 240, mean_per_hour: "30.00" },
});
const fees = () => ({ ...base(), basis: "transaction_fee_paid", unit: "stroops", include_failed: true,
  intervals: ["100", "1000", "10000", "100000", "1000000", "10000000", null].map((max, i) => ({
    id: "range_" + i, min_stroops: i ? ["100", "1000", "10000", "100000", "1000000", "10000000"][i - 1] : "0", max_stroops: max,
    min_inclusive: i === 0, max_inclusive: max !== null, count: i === 0 ? 10 : 0,
    successful_count: i === 0 ? 9 : 0, failed_count: i === 0 ? 1 : 0, fee_paid_stroops: i === 0 ? "1000" : "0",
  })),
  summary: { transaction_count: 10, successful_transaction_count: 9, failed_transaction_count: 1, fee_paid_stroops: "1000" },
});
const size = () => ({ ...base(), unit: "bytes", representation: "ledger-close-meta-xdr", compression: "none", framing: "raw-unframed-xdr",
  baseline: { baseline_complete: true, baseline_cumulative_bytes: "9007199254740993", origin_date: "2015-09-30T00:00:00Z" },
  points: [{ start: base().range.from, end: base().range.to, state: "complete", cumulative_bytes: "9007199254741000", added_bytes: "7", ledger_count: 1, complete_day_count: 1, expected_day_count: 1 }],
  summary: { end_cumulative_bytes: "9007199254741000", added_bytes: "7", ledger_count: 1 },
});
const types = () => ({ ...base(), taxonomy: "operation-family-v1", counting_unit: "logical_transaction", fee_bump_policy: "unwrap_inner_transaction_count_once", include_failed: true,
  types: [{ id: "payments", label: "Payments", operation_codes: ["payment"] }, { id: "mixed", label: "Mixed operations", operation_codes: [] }],
  points: [{ start: base().range.from, end: base().range.to, state: "complete", partial_edge: false, complete_day_count: 1, expected_day_count: 1,
    transaction_count: 4, successful_transaction_count: 3, failed_transaction_count: 1, operation_count: 7,
    by_type: [{ id: "payments", count: 3, successful_count: 2, failed_count: 1 }, { id: "mixed", count: 1, successful_count: 1, failed_count: 0 }] }],
  summary: { transaction_count: 4, successful_transaction_count: 3, failed_transaction_count: 1, operation_count: 7,
    by_type: [{ id: "payments", count: 3, successful_count: 2, failed_count: 1 }, { id: "mixed", count: 1, successful_count: 1, failed_count: 0 }] },
});

test("aggregate requests use exclusive end dates, real endpoint parameters and chosen intervals", () => {
  assert.equal(typeof aggregates.analyticsAggregatePath, "function");
  const range = parseRange(new URLSearchParams("range=7d&granularity=1w"), "2026-11-06");
  const url = new URL(aggregates.analyticsAggregatePath("transactions/types", range), "https://example.test");
  assert.equal(url.pathname, "/statistics/transactions/types");
  assert.equal(url.searchParams.get("from"), "2026-10-30");
  assert.equal(url.searchParams.get("to"), "2026-11-06");
  assert.equal(url.searchParams.get("granularity"), "1w");
  assert.equal(url.searchParams.get("taxonomy"), "operation-family-v1");
  assert.equal(url.searchParams.get("include_failed"), "true");
  assert.match(aggregates.analyticsAggregatePath("network/activity-hours", range, "transactions"), /measure=transactions/);
});
test("hourly heatmaps normalize exposure, preserve unobserved cells and reconcile the total", () => {
  assert.equal(typeof aggregates.parseAnalyticsAggregate, "function");
  const data = aggregates.parseAnalyticsAggregate("network/activity-hours", hours());
  assert.equal(data.kind, "hours");
  if (data.kind !== "hours") throw new Error("Wrong adapter");
  assert.equal(data.cells.length, 168);
  assert.equal(data.cells[0].mean_count_per_hour, "30.00");
  assert.equal(data.cells[24].mean_count_per_hour, null);
  const unequal = hours(); unequal.cells[0].complete_hour_count = 2; unequal.cells[0].expected_hour_count = 2; unequal.cells[0].mean_count_per_hour = "15.00";
  unequal.range.complete_hour_count = 25; unequal.range.expected_hour_count = 25; unequal.summary.mean_per_hour = "28.80";
  assert.doesNotThrow(() => aggregates.parseAnalyticsAggregate("network/activity-hours", unequal));
  unequal.cells[0].mean_count_per_hour = "30.00";
  assert.throws(() => aggregates.parseAnalyticsAggregate("network/activity-hours", unequal), /reconcile/i);
});
test("fee bands retain exact stroops and reject impossible paid sums rather than plotting them", () => {
  const data = aggregates.parseAnalyticsAggregate("fees/distribution", fees());
  assert.equal(data.kind, "fees");
  if (data.kind !== "fees") throw new Error("Wrong adapter");
  assert.equal(data.summary.fee_paid_stroops, "1000");
  const invalid = fees(); invalid.intervals[0].fee_paid_stroops = "1001"; invalid.summary.fee_paid_stroops = "1001";
  assert.throws(() => aggregates.parseAnalyticsAggregate("fees/distribution", invalid), /reconcile/i);
  const overflow = fees(); overflow.intervals[6].count = 1; overflow.intervals[6].successful_count = 1; overflow.summary.transaction_count++;
  overflow.summary.successful_transaction_count++;
  assert.throws(() => aggregates.parseAnalyticsAggregate("fees/distribution", overflow), /reconcile/i);
});
test("complete fee distribution reconciles paid stroops for an empty open-ended band", () => {
  const raw = fees();
  const emptyBand = raw.intervals.at(-1)!;
  const empty = aggregates.parseAnalyticsAggregate("fees/distribution", raw);
  if (empty.kind !== "fees") throw new Error("Wrong adapter");
  assert.equal(empty.intervals.at(-1)?.count, "0");
  assert.equal(empty.intervals.at(-1)?.fee_paid_stroops, "0");

  emptyBand.fee_paid_stroops = "50000000";
  raw.summary.fee_paid_stroops = "50001000";
  assert.throws(
    () => aggregates.parseAnalyticsAggregate("fees/distribution", raw),
    /counts and paid fees do not reconcile with the fee ranges/,
  );
});

test("history size keeps integer precision and verifies cumulative bytes against its baseline", () => {
  const data = aggregates.parseAnalyticsAggregate("ledgers/history-size", size());
  assert.equal(data.kind, "size");
  if (data.kind !== "size") throw new Error("Wrong adapter");
  assert.equal(data.points[0].cumulative_bytes, "9007199254741000");
  const broken = size(); broken.points[0].added_bytes = "8";
  assert.throws(() => aggregates.parseAnalyticsAggregate("ledgers/history-size", broken), /reconcile/i);
});
test("complete period growth remains available when the cumulative history baseline is missing", () => {
  const raw = size();
  const response = { ...raw, baseline: { ...raw.baseline, baseline_complete: false, baseline_cumulative_bytes: null },
    points: raw.points.map(point => ({ ...point, cumulative_bytes: null })), summary: { ...raw.summary, end_cumulative_bytes: null } };
  const data = aggregates.parseAnalyticsAggregate("ledgers/history-size", response);
  if (data.kind !== "size") throw new Error("Wrong adapter");
  assert.equal(data.complete, false);
  assert.equal(data.growthComplete, true);
  assert.equal(data.summary.end_cumulative_bytes, null);
  assert.equal(data.summary.added_bytes, "7");
  assert.equal(data.summary.ledger_count, "1");
  assert.equal(data.points[0].cumulative_bytes, null);
  assert.equal(data.points[0].added_bytes, "7");
  assert.equal(aggregates.historySizeView(data), "added");
  assert.equal(aggregates.historySizeView(data, "cumulative"), "added");
  const incorrect = { ...response, summary: { ...response.summary, added_bytes: "8" } };
  assert.throws(() => aggregates.parseAnalyticsAggregate("ledgers/history-size", incorrect), /reconcile/i);
});
test("zero growth and explicit growth views stay distinct from unavailable history", () => {
  const raw = size();
  const response = { ...raw, baseline: { ...raw.baseline, baseline_complete: false, baseline_cumulative_bytes: null },
    points: raw.points.map(point => ({ ...point, cumulative_bytes: null, added_bytes: "0" })), summary: { ...raw.summary, end_cumulative_bytes: null, added_bytes: "0" } };
  const zero = aggregates.parseAnalyticsAggregate("ledgers/history-size", response);
  if (zero.kind !== "size") throw new Error("Wrong adapter");
  assert.equal(zero.summary.added_bytes, "0");
  assert.equal(zero.growthComplete, true);
  assert.equal(aggregates.historySizeView(zero), "added");
  const complete = aggregates.parseAnalyticsAggregate("ledgers/history-size", raw);
  if (complete.kind !== "size") throw new Error("Wrong adapter");
  assert.equal(aggregates.historySizeView(complete), "cumulative");
  assert.equal(aggregates.historySizeView(complete, "added"), "added");
});
test("transaction families count each transaction once and reconcile successes and summaries", () => {
  const data = aggregates.parseAnalyticsAggregate("transactions/types", types());
  assert.equal(data.kind, "types");
  if (data.kind !== "types") throw new Error("Wrong adapter");
  assert.equal(data.points[0].transaction_count, "4");
  assert.equal(data.points[0].operation_count, "7");
  assert.equal(data.types[1].id, "mixed");
  const duplicate = types(); duplicate.points[0].by_type[1].count = 2;
  assert.throws(() => aggregates.parseAnalyticsAggregate("transactions/types", duplicate), /reconcile/i);
  const missing = types(); missing.points[0].by_type.pop();
  assert.throws(() => aggregates.parseAnalyticsAggregate("transactions/types", missing), /reconcile/i);
});
test("complete transaction outcomes reconcile across days", () => {
  const raw = types();
  raw.summary.successful_transaction_count = 4;
  raw.summary.failed_transaction_count = 0;
  raw.summary.by_type[0].successful_count = 3;
  raw.summary.by_type[0].failed_count = 0;
  assert.throws(
    () => aggregates.parseAnalyticsAggregate("transactions/types", raw),
    /reconcile/i,
  );
});

test("complete transaction outcomes reconcile across days for each type", () => {
  const raw = types();
  raw.summary.by_type[0].successful_count = 3;
  raw.summary.by_type[0].failed_count = 0;
  raw.summary.by_type[1].successful_count = 0;
  raw.summary.by_type[1].failed_count = 1;
  assert.throws(
    () => aggregates.parseAnalyticsAggregate("transactions/types", raw),
    /reconcile/i,
  );
});

test("incomplete coverage suppresses full totals while preserving known points and gaps", () => {
  const partial = size(); partial.watermark.complete = false; partial.baseline.baseline_complete = false;
  const data = aggregates.parseAnalyticsAggregate("ledgers/history-size", partial);
  assert.equal(data.complete, false);
  if (data.kind !== "size") throw new Error("Wrong adapter");
  assert.equal(data.summary.end_cumulative_bytes, null);
  assert.equal(data.summary.added_bytes, null);
  assert.equal(data.growthComplete, false);
  assert.equal(data.points[0].cumulative_bytes, null);
  assert.equal(data.points[0].added_bytes, "7");
  const gapped = types(); gapped.watermark.complete = false; gapped.points[0].state = "missing";
  const result = aggregates.parseAnalyticsAggregate("transactions/types", gapped);
  if (result.kind !== "types") throw new Error("Wrong adapter");
  assert.equal(result.points[0].transaction_count, null);
  assert.equal(result.summary.transaction_count, null);
});
test("mismatched ranges and unsafe count numbers never appear as valid live observations", () => {
  const range = parseRange(new URLSearchParams("range=7d"), "2026-11-06");
  assert.throws(() => aggregates.parseAnalyticsAggregate("transactions/types", types(), range), /range/i);
  const unsafe = types(); unsafe.points[0].transaction_count = Number.MAX_SAFE_INTEGER + 1;
  assert.throws(() => aggregates.parseAnalyticsAggregate("transactions/types", unsafe));
});

for (const [label, from, to] of [
  ["shifted offsets", "2026-11-02T00:00:00-08:00", "2026-11-03T00:00:00-08:00"],
  ["shifted end", "2026-11-02T00:00:00Z", "2026-11-03T01:00:00Z"],
  ["local time", "2026-11-02T00:00:00", "2026-11-03T00:00:00"],
  ["sub-millisecond shift", "2026-11-02T00:00:00.000001Z", "2026-11-03T00:00:00Z"],
] as const) {
  test(`analytics range rejects ${label} with the requested calendar labels`, () => {
    const expected = { from: "2026-11-02", to: "2026-11-02" };
    const raw = fees();
    raw.range = { ...raw.range, from, to };
    assert.throws(
      () => aggregates.parseAnalyticsAggregate("fees/distribution", raw, expected),
      /does not match the selected date range/,
    );
  });
}

test("analytics range accepts equivalent midnight encodings and retains the provider's bounds", () => {
  const expected = { from: "2026-11-02", to: "2026-11-02" };
  for (const [from, to] of [
    ["2026-11-02", "2026-11-03"],
    ["2026-11-01T16:00:00-08:00", "2026-11-03T01:00:00+01:00"],
    ["2026-11-02T00:00:00.000000Z", "2026-11-03T00:00:00Z"],
  ] as const) {
    const raw = fees();
    raw.range = { ...raw.range, from, to };
    const data = aggregates.parseAnalyticsAggregate("fees/distribution", raw, expected);
    assert.equal(data.complete, true);
    assert.deepEqual(data.range, raw.range);

    raw.watermark.complete = false;
    const partial = aggregates.parseAnalyticsAggregate("fees/distribution", raw, expected);
    if (partial.kind !== "fees") throw new Error("Wrong adapter");
    assert.equal(partial.complete, false);
    assert.equal(partial.summary.transaction_count, null);
    assert.deepEqual(partial.range, raw.range);
  }
});

test("known zero activity stays zero, while duplicate matrix cells cannot masquerade as coverage", () => {
  const zero = hours();
  for (const cell of zero.cells.filter(cell => cell.expected_hour_count > 0)) { cell.total_count = 0; cell.successful_count = 0; cell.failed_count = 0; cell.mean_count_per_hour = "0.00"; }
  zero.summary = { total_count: 0, successful_count: 0, failed_count: 0, mean_per_hour: "0.00" };
  const data = aggregates.parseAnalyticsAggregate("network/activity-hours", zero);
  if (data.kind !== "hours") throw new Error("Wrong adapter");
  assert.equal(data.cells[0].total_count, "0");
  assert.equal(data.cells[24].total_count, null);
  zero.cells[1] = zero.cells[0];
  assert.throws(() => aggregates.parseAnalyticsAggregate("network/activity-hours", zero), /reconcile/i);
});

test("full-coverage responses cannot omit a time interval or disagree on separate operation totals", () => {
  const missingDay = types();
  missingDay.range.to = "2026-11-04T00:00:00Z"; missingDay.range.expected_day_count = 2; missingDay.range.complete_day_count = 2;
  assert.throws(() => aggregates.parseAnalyticsAggregate("transactions/types", missingDay), /reconcile/i);
  const wrongOperations = types(); wrongOperations.summary.operation_count = 8;
  assert.throws(() => aggregates.parseAnalyticsAggregate("transactions/types", wrongOperations), /reconcile/i);
});

test("success percentages round exact count ratios and keep missing or empty periods unavailable", () => {
  assert.equal(typeof aggregates.formatCountPercentage, "function");
  assert.equal(aggregates.formatCountPercentage("2", "3"), "66.67%");
  assert.equal(aggregates.formatCountPercentage("0", "0"), "—");
  assert.equal(aggregates.formatCountPercentage(null, "4"), "—");
  assert.equal(aggregates.formatCountPercentage("9007199254740993", "18014398509481986"), "50.00%");
});

test("long aggregate windows join exact bytes and counts rather than truncating history", async()=>{
  const history=await import("../src/lib/analytics-aggregate-history");
  assert.equal(typeof history.mergeAnalyticsAggregates,"function");
  const a=size(), b=size();b.range.from=a.range.to;b.range.to="2026-11-04T00:00:00Z";b.baseline.baseline_cumulative_bytes=a.summary.end_cumulative_bytes;b.points[0]={...b.points[0],start:b.range.from,end:b.range.to,added_bytes:"9",cumulative_bytes:"9007199254741009"};b.summary.added_bytes="9";b.summary.end_cumulative_bytes="9007199254741009";
  const result=history.mergeAnalyticsAggregates("ledgers/history-size",[aggregates.parseAnalyticsAggregate("ledgers/history-size",a),aggregates.parseAnalyticsAggregate("ledgers/history-size",b)],{from:"2026-11-02",to:"2026-11-03"});
  assert.equal(result.kind,"size");if(result.kind!=="size")throw Error("Wrong type");assert.equal(result.summary.added_bytes,"16");assert.equal(result.summary.end_cumulative_bytes,"9007199254741009");assert.equal(result.points.length,2);
});
test("long fee distributions sum bands exactly and never average period quantiles", async()=>{
  const history=await import("../src/lib/analytics-aggregate-history");assert.equal(typeof history.mergeAnalyticsAggregates,"function");
  const a=fees(),b=fees();b.range.from=a.range.to;b.range.to="2026-11-04T00:00:00Z";
  const result=history.mergeAnalyticsAggregates("fees/distribution",[aggregates.parseAnalyticsAggregate("fees/distribution",a),aggregates.parseAnalyticsAggregate("fees/distribution",b)],{from:"2026-11-02",to:"2026-11-03"});
  if(result.kind!=="fees")throw Error("Wrong type");assert.equal(result.summary.transaction_count,"20");assert.equal(result.summary.fee_paid_stroops,"2000");assert.equal(result.summary.quantiles,undefined);
});
test("long hourly history weights exposure and preserves hours absent from a shorter window", async()=>{
  const history=await import("../src/lib/analytics-aggregate-history");assert.equal(typeof history.mergeAnalyticsAggregates,"function");
  const a=hours(),b=hours();b.range.from="2026-11-03T00:00:00Z";b.range.to="2026-11-24T00:00:00Z";b.range.complete_day_count=21;b.range.expected_day_count=21;b.range.complete_hour_count=504;b.range.expected_hour_count=504;
  b.cells=b.cells.map(c=>({...c,total_count:30,successful_count:20,failed_count:10,complete_hour_count:3,expected_hour_count:3,mean_count_per_hour:"10.00",state:"complete"}));b.summary={total_count:5040,successful_count:3360,failed_count:1680,mean_per_hour:"10.00"};
  const result=history.mergeAnalyticsAggregates("network/activity-hours",[aggregates.parseAnalyticsAggregate("network/activity-hours",a),aggregates.parseAnalyticsAggregate("network/activity-hours",b)],{from:"2026-11-02",to:"2026-11-23"});
  if(result.kind!=="hours")throw Error("Wrong type");assert.equal(Number(result.cells[0].mean_count_per_hour),15);assert.equal(Number(result.cells[24].mean_count_per_hour),10);assert.equal(result.summary.total_count,"5760");
  assert.equal(result.summary.mean_per_hour, "10.909090");
});

test("partial fee history accepts absent quantiles as null and keeps full-period counts unavailable",()=>{
  const raw=fees();
  const data=aggregates.parseAnalyticsAggregate("fees/distribution",{...raw,watermark:{...raw.watermark,complete:false},summary:{...raw.summary,quantiles:null}});
  if(data.kind!=="fees")throw Error("Wrong type");
  assert.equal(data.complete,false);assert.equal(data.summary.transaction_count,null);assert.equal(data.summary.quantiles,undefined);
});

test("observed hourly and fee views are explicit and do not mutate missing full-period values",async()=>{
 const views=await import("../src/lib/analytics-observed");assert.equal(typeof views.analyticsObservedView,"function");
 const h=hours();const raw={...h,watermark:{...h.watermark,complete:false},summary:{...h.summary,observed_total_count:720,observed_successful_count:480,observed_failed_count:240},cells:h.cells.map(c=>({...c,observed_total_count:c.total_count??0,observed_successful_count:c.successful_count??0,observed_failed_count:c.failed_count??0}))};
 const data=aggregates.parseAnalyticsAggregate("network/activity-hours",raw),view=views.analyticsObservedView(data);
 if(view.kind!=="hours"||data.kind!=="hours")throw Error("Wrong type");assert.equal(view.observedOnly,true);assert.equal(view.summary.total_count,"720");assert.equal(Number(view.summary.mean_per_hour),30);assert.equal(data.summary.total_count,null);assert.equal(view.complete,false);
 assert.equal(view.summary.mean_per_hour,"30.000000");
 assert.equal(view.cells[24].mean_count_per_hour,null);
 assert.throws(()=>views.analyticsObservedView({...data,summary:{...data.summary,observed_total_count:"721"}}),/do not reconcile/);
 const f=fees();const fd=aggregates.parseAnalyticsAggregate("fees/distribution",{...f,watermark:{...f.watermark,complete:false},summary:{...f.summary,quantiles:null,observed_transaction_count:10,observed_fee_paid_stroops:"1000"},intervals:f.intervals.map(b=>({...b,observed_count:b.count,observed_fee_paid_stroops:b.fee_paid_stroops}))});
 const fv=views.analyticsObservedView(fd);if(fv.kind!=="fees")throw Error("Wrong type");assert.equal(fv.observedOnly,true);assert.equal(fv.summary.transaction_count,"10");assert.equal(fv.summary.fee_paid_stroops,"1000");assert.equal(fv.summary.quantiles,undefined);
});

test("observed fee distribution reconciles paid stroops for an empty open-ended band", async () => {
  const { analyticsObservedView } = await import("../src/lib/analytics-observed");
  const raw = fees();
  const observed = {
    ...raw,
    watermark: { ...raw.watermark, complete: false },
    summary: { ...raw.summary, observed_transaction_count: 10, observed_fee_paid_stroops: "1000" },
    intervals: raw.intervals.map((band) => ({
      ...band,
      observed_count: band.count,
      observed_fee_paid_stroops: band.fee_paid_stroops,
    })),
  };
  const empty = analyticsObservedView(aggregates.parseAnalyticsAggregate("fees/distribution", observed));
  if (empty.kind !== "fees") throw new Error("Wrong adapter");
  assert.equal(empty.observedOnly, true);
  assert.equal(empty.intervals.at(-1)?.count, "0");
  assert.equal(empty.intervals.at(-1)?.fee_paid_stroops, "0");

  observed.intervals.at(-1)!.observed_fee_paid_stroops = "50000000";
  observed.summary.observed_fee_paid_stroops = "50001000";
  const partial = aggregates.parseAnalyticsAggregate("fees/distribution", observed);
  assert.equal(partial.complete, false);
  assert.throws(() => analyticsObservedView(partial), /Observed historical counts do not reconcile/);
});

test("default size view favors the measure with usable historical coverage while preserving explicit choice",()=>{
 const data=aggregates.parseAnalyticsAggregate("ledgers/history-size",size());if(data.kind!=="size")throw Error("Wrong type");
 const partial={...data,complete:false,growthComplete:false,points:[data.points[0],{...data.points[0],cumulative_bytes:null,added_bytes:"9"}]};
 assert.equal(aggregates.historySizeView(partial),"added");assert.equal(aggregates.historySizeView(partial,"cumulative"),"cumulative");
});

test("exact single-operation-type-v1 taxonomy validates, merges multi-window pages, sorts by count and filters cleanly", async () => {
  const history = await import("../src/lib/analytics-aggregate-history");
  const range = parseRange(new URLSearchParams("range=7d&granularity=1w"), "2026-11-06");
  const exactUrl = new URL(aggregates.analyticsAggregatePath("transactions/types", range, "single-operation-type-v1"), "https://example.test");
  assert.equal(exactUrl.searchParams.get("taxonomy"), "single-operation-type-v1");
  assert.equal(aggregates.transactionTypesTaxonomy(null), "operation-family-v1");
  assert.equal(aggregates.transactionTypesTaxonomy("single-operation-type-v1"), "single-operation-type-v1");

  const exactRaw = {
    ...base(),
    taxonomy: "single-operation-type-v1" as const,
    counting_unit: "logical_transaction" as const,
    fee_bump_policy: "unwrap_inner_transaction_count_once" as const,
    include_failed: true as const,
    types: [
      { id: "payment", label: "Payment", family: "payments", operation_codes: ["payment"] },
      { id: "invoke_host_function", label: "Invoke host function", family: "soroban", operation_codes: ["invoke_host_function"] },
      { id: "inflation", label: "Inflation", family: "configuration", operation_codes: ["inflation"] },
      { id: "mixed", label: "Mixed operations", family: "mixed", operation_codes: [] },
    ],
    points: [{
      start: base().range.from, end: base().range.to, state: "complete", partial_edge: false, complete_day_count: 1, expected_day_count: 1,
      transaction_count: 16, successful_transaction_count: 14, failed_transaction_count: 2, operation_count: 25,
      by_type: [
        { id: "payment", count: 5, successful_count: 5, failed_count: 0 },
        { id: "invoke_host_function", count: 9, successful_count: 7, failed_count: 2 },
        { id: "inflation", count: 0, successful_count: 0, failed_count: 0 },
        { id: "mixed", count: 2, successful_count: 2, failed_count: 0 },
      ],
    }],
    summary: {
      transaction_count: 16, successful_transaction_count: 14, failed_transaction_count: 2, operation_count: 25,
      by_type: [
        { id: "payment", count: 5, successful_count: 5, failed_count: 0 },
        { id: "invoke_host_function", count: 9, successful_count: 7, failed_count: 2 },
        { id: "inflation", count: 0, successful_count: 0, failed_count: 0 },
        { id: "mixed", count: 2, successful_count: 2, failed_count: 0 },
      ],
    },
  };

  const parsed = aggregates.parseAnalyticsAggregate("transactions/types", exactRaw);
  assert.equal(parsed.kind, "types");
  if (parsed.kind !== "types") throw new Error("Wrong adapter");
  assert.equal(parsed.taxonomy, "single-operation-type-v1");
  const ordered = aggregates.orderTransactionTypes(parsed);
  assert.deepEqual(ordered.map(t => t.id), ["invoke_host_function", "payment", "mixed", "inflation"]);
  assert.deepEqual(ordered.map(t => t.totalCount), ["9", "5", "2", "0"]);

  const allIds = ordered.map(t => t.id);
  assert.equal(aggregates.toggleExactOperationType(allIds, undefined, "payment"), "payment");
  assert.equal(aggregates.toggleExactOperationType(allIds, ["payment"], "invoke_host_function"), "invoke_host_function,payment");
  assert.equal(aggregates.toggleExactOperationType(allIds, ["payment"], "payment"), null);
  assert.equal(aggregates.toggleExactOperationType(allIds, ["invoke_host_function", "payment", "mixed"], "inflation"), null);

  const page2 = {
    ...exactRaw,
    range: { ...exactRaw.range, from: exactRaw.range.to, to: "2026-11-04T00:00:00Z" },
    points: [{ ...exactRaw.points[0], start: exactRaw.range.to, end: "2026-11-04T00:00:00Z" }],
  };
  const merged = history.mergeAnalyticsAggregates(
    "transactions/types",
    [parsed, aggregates.parseAnalyticsAggregate("transactions/types", page2)],
    { from: "2026-11-02", to: "2026-11-03" },
  );
  if (merged.kind !== "types") throw new Error("Wrong merged adapter");
  assert.equal(merged.taxonomy, "single-operation-type-v1");
  assert.equal(merged.summary.transaction_count, "32");
  assert.equal(merged.summary.by_type.find(t => t.id === "invoke_host_function")?.count, "18");

  const mixedTaxPage2 = types();
  mixedTaxPage2.range.from = exactRaw.range.to;
  mixedTaxPage2.range.to = "2026-11-04T00:00:00Z";
  mixedTaxPage2.points[0] = { ...mixedTaxPage2.points[0], start: exactRaw.range.to, end: "2026-11-04T00:00:00Z" };
  assert.throws(
    () => history.mergeAnalyticsAggregates(
      "transactions/types",
      [parsed, aggregates.parseAnalyticsAggregate("transactions/types", mixedTaxPage2)],
      { from: "2026-11-02", to: "2026-11-03" },
    ),
    /classifications changed/i,
  );
});

test("the requested transaction classification cannot be replaced by another valid taxonomy", async () => {
  const { loadAnalyticsAggregateHistory } = await import("../src/lib/analytics-aggregate-history");
  await assert.rejects(loadAnalyticsAggregateHistory("transactions/types", { from: "2026-11-02", to: "2026-11-02", granularity: "1d" }, "single-operation-type-v1", async () => types()), /classification|taxonomy/i);
});

// Transaction types: an incomplete range counts only what its complete periods report.
const typesOverTwoDays = () => {
  const raw = types();
  raw.range.to = "2026-11-04T00:00:00Z"; raw.range.expected_day_count = 2;
  raw.watermark.complete = false;
  const missing = { ...raw.points[0], start: "2026-11-03T00:00:00Z", end: "2026-11-04T00:00:00Z", state: "missing", complete_day_count: 0 };
  return { ...raw, points: [raw.points[0], missing] };
};
const parseTypes = (raw: unknown) => {
  const data = aggregates.parseAnalyticsAggregate("transactions/types", raw);
  if (data.kind !== "types") throw new Error("Wrong adapter");
  return data;
};

test("a type that no complete period reports is unknown, not zero transactions", () => {
  const gapped = types(); gapped.watermark.complete = false; gapped.points[0].state = "missing";
  const data = parseTypes(gapped);
  assert.equal(data.complete, false);
  const ordered = aggregates.orderTransactionTypes(data);
  assert.deepEqual(ordered.map(type => [type.id, type.totalCount]), [["payments", null], ["mixed", null]]);
  assert.equal(ordered.some(aggregates.hasTransactions), false);
  assert.equal(aggregates.largestTransactionType(ordered), null);
});

test("an incomplete range adds up its complete periods and leaves the missing ones out", () => {
  const data = parseTypes(typesOverTwoDays());
  assert.equal(data.complete, false);
  assert.equal(data.summary.transaction_count, null);
  const ordered = aggregates.orderTransactionTypes(data);
  assert.deepEqual(ordered.map(type => [type.id, type.totalCount]), [["payments", "3"], ["mixed", "1"]]);
  assert.equal(aggregates.largestTransactionType(ordered)?.id, "payments");
});

test("a complete range keeps the source's own totals, and a counted zero stays zero", () => {
  const raw = types();
  raw.points[0].by_type = [{ id: "payments", count: 4, successful_count: 3, failed_count: 1 }, { id: "mixed", count: 0, successful_count: 0, failed_count: 0 }];
  raw.summary.by_type = raw.points[0].by_type.map(row => ({ ...row }));
  const ordered = aggregates.orderTransactionTypes(parseTypes(raw));
  assert.deepEqual(ordered.map(type => type.totalCount), ["4", "0"]);
  assert.deepEqual(ordered.map(aggregates.hasTransactions), [true, false]);
});

test("the largest operation family is the one with the most transactions, not the first the source lists", () => {
  const raw = types();
  // The source lists Payments first; Mixed has more transactions in this range.
  raw.points[0].by_type = [{ id: "payments", count: 1, successful_count: 1, failed_count: 0 }, { id: "mixed", count: 3, successful_count: 2, failed_count: 1 }];
  raw.summary.by_type = raw.points[0].by_type.map(row => ({ ...row }));
  const ordered = aggregates.orderTransactionTypes(parseTypes(raw));
  // Families keep the source's order, so that their colours do not move with the range.
  assert.deepEqual(ordered.map(type => type.id), ["payments", "mixed"]);
  assert.equal(aggregates.largestTransactionType(ordered)?.id, "mixed");
  assert.equal(aggregates.largestTransactionType([...ordered].reverse())?.id, "mixed");
});

test("the largest type breaks a tie by the source's order, compares exact counts and ignores empty or uncounted types", () => {
  const type = (id: string, originalIndex: number, totalCount: string | null) => ({ id, originalIndex, totalCount });
  const tied = [type("trading", 2, "7"), type("payments", 0, "7"), type("soroban", 1, "7")];
  assert.equal(aggregates.largestTransactionType(tied)?.id, "payments");
  assert.equal(aggregates.largestTransactionType([...tied].reverse())?.id, "payments");
  // Beyond the float-safe range the larger count still wins.
  assert.equal(aggregates.largestTransactionType([type("a", 0, "9007199254740992"), type("b", 1, "9007199254740993")])?.id, "b");
  assert.equal(aggregates.largestTransactionType([type("a", 0, null), type("b", 1, "0"), type("c", 2, "2")])?.id, "c");
  assert.equal(aggregates.largestTransactionType([type("a", 0, null), type("b", 1, "0")]), null);
  assert.equal(aggregates.largestTransactionType([]), null);
  assert.equal(aggregates.hasTransactions(type("a", 0, null)), false);
});

test("exact operation types sort by count with uncounted types last in the source's order", () => {
  const raw = { ...types(), taxonomy: "single-operation-type-v1" as const };
  raw.watermark.complete = false; raw.points[0].state = "missing";
  assert.deepEqual(aggregates.orderTransactionTypes(parseTypes(raw)).map(type => [type.id, type.totalCount]), [["payments", null], ["mixed", null]]);
  const counted = { ...types(), taxonomy: "single-operation-type-v1" as const };
  counted.points[0].by_type = [{ id: "payments", count: 1, successful_count: 1, failed_count: 0 }, { id: "mixed", count: 3, successful_count: 2, failed_count: 1 }];
  counted.summary.by_type = counted.points[0].by_type.map(row => ({ ...row }));
  assert.deepEqual(aggregates.orderTransactionTypes(parseTypes(counted)).map(type => type.id), ["mixed", "payments"]);
});
