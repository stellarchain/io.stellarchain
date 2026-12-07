import { test } from "node:test";
import assert from "node:assert/strict";
import * as activity from "../src/lib/activity-overview";
import { activityQuery, activityView } from "../src/lib/activity-route";
import { dayOffset } from "../src/lib/utc-day";
import type { AnalyticsAggregate } from "../src/lib/analytics-aggregates";

type Types = Extract<AnalyticsAggregate, { kind: "types" }>;
function fixture(): Types {
  const from = "2026-10-31",
    to = "2026-11-07";
  const counts = {
    transaction_count: "4",
    successful_transaction_count: "3",
    failed_transaction_count: "1",
    operation_count: "7",
  };
  return {
    kind: "types",
    complete: true,
    taxonomy: "operation-family-v1",
    counting_unit: "logical_transaction",
    fee_bump_policy: "unwrap_inner_transaction_count_once",
    include_failed: true,
    range: { from: from + "T00:00:00Z", to: to + "T00:00:00Z" },
    watermark: {
      through_ledger: "65300000",
      closed_at: to + "T00:00:00Z",
      complete: true,
      missing_ranges: [],
      provisional_included: false,
    },
    types: [
      { id: "payments", label: "Payments", operation_codes: ["payment"] },
    ],
    points: Array.from({ length: 7 }, (_, i) => ({
      start: dayOffset(from, i) + "T00:00:00Z",
      end: dayOffset(from, i + 1) + "T00:00:00Z",
      state: "complete",
      complete_day_count: 1,
      expected_day_count: 1,
      ...counts,
      by_type: [
        {
          id: "payments",
          count: "4",
          successful_count: "3",
          failed_count: "1",
        },
      ],
    })),
    summary: {
      transaction_count: "28",
      successful_transaction_count: "21",
      failed_transaction_count: "7",
      operation_count: "49",
      by_type: [
        {
          id: "payments",
          count: "28",
          successful_count: "21",
          failed_count: "7",
        },
      ],
    },
  };
}

// Transactions and Operations share one rule for which view a URL opens and one for the URL a view is written as.
test("an activity page opens on its records unless the link names the overview or carries its settings", () => {
  const cases = [
    // The bare page, and links that carry neither a view nor an overview setting.
    ["", "records"],
    ["q=operation", "records"],
    // An explicit view.
    ["view=records", "records"],
    ["view=overview", "overview"],
    // Filter links written before the records were the default still open them.
    ["result=failed", "records"],
    ["result=", "records"],
    ["family=payments", "records"],
    ["family=trading", "records"],
    ["family=contracts", "records"],
    ["family=configuration", "records"],
    ["family=all", "records"],
    ["hide_failed=1&tx_types=payment", "records"],
    // A family the page does not know is still a records link: the list falls back to all operations.
    ["family=invalid", "records"],
    ["view=records&family=invalid", "records"],
    // The overview wins over filters it does not use, and keeps its own state.
    ["view=overview&result=failed&family=payments", "overview"],
    ["view=overview&range=90d&weekday=2&hour=14", "overview"],
    // An overview link written while the overview was the default carries its settings and no view.
    ["range=90d", "overview"],
    ["range=", "overview"],
    ["weekday=2&hour=14", "overview"],
    ["hour=14", "overview"],
    ["q=GABC&range=7d", "overview"],
    // A named view wins over those settings.
    ["view=records&range=90d", "records"],
    ["view=records&range=90d&weekday=2&hour=14", "records"],
    // Anything else in `view` is not the overview.
    ["view=unknown", "records"],
    ["view=unknown&family=payments", "records"],
    ["view=Overview", "records"],
    ["view=", "records"],
    // The first of repeated values is the one read.
    ["view=overview&view=records", "overview"],
    ["view=records&view=overview", "records"],
  ] as const;
  for (const [query, view] of cases) {
    assert.equal(activityView(new URLSearchParams(query)), view, query);
  }
});

test("the records are written without a view unless an overview setting stays, and the overview is always named", () => {
  const written = (query: string, values: Record<string, string | null>, view: "records" | "overview") =>
    activityQuery(new URLSearchParams(query), values, view);
  // The default view has the bare address.
  assert.equal(written("", {}, "records"), "");
  assert.equal(written("view=overview", {}, "records"), "");
  // A link that named the records is rewritten to the same address a fresh visit has.
  assert.equal(written("view=records", { family: "payments" }, "records"), "?family=payments");
  assert.equal(written("view=records&result=failed", { result: null }, "records"), "");
  assert.equal(written("", { result: "failed" }, "records"), "?result=failed");
  // The overview is named, with or without state of its own.
  assert.equal(written("", {}, "overview"), "?view=overview");
  assert.equal(written("view=overview", { range: "90d" }, "overview"), "?view=overview&range=90d");
  assert.equal(written("view=overview&range=90d", { range: null }, "overview"), "?view=overview");
  assert.equal(written("family=payments", { weekday: null, hour: null }, "overview"), "?family=payments&view=overview");
  // Every other parameter survives a change of view, so each view finds its state again. A period
  // kept for the overview would open it, so the records are then named.
  assert.equal(written("view=overview&range=90d&weekday=2&hour=14", { weekday: null, hour: null }, "records"), "?view=records&range=90d");
  assert.equal(written("view=records&range=90d", { family: "payments" }, "records"), "?view=records&range=90d&family=payments");
  assert.equal(written("view=records&range=90d", { range: null }, "records"), "");
  assert.equal(written("view=records&range=90d", {}, "overview"), "?view=overview&range=90d");
  assert.equal(written("range=90d&q=GABC", { weekday: null, hour: null }, "overview"), "?range=90d&q=GABC&view=overview");
  // Values are encoded, and the input is left as it was.
  const before = new URLSearchParams("q=a b&view=records");
  assert.equal(activityQuery(before, { q: "a&b" }, "records"), "?q=a%26b");
  assert.equal(before.toString(), "q=a+b&view=records");
});

test("what a view is written as is what opens it", () => {
  for (const query of ["", "view=records", "view=overview", "family=payments&view=records", "range=90d&view=overview", "result=failed", "range=90d", "weekday=2&hour=14", "view=records&range=90d"]) {
    for (const view of ["records", "overview"] as const) {
      const next = activityQuery(new URLSearchParams(query), {}, view);
      assert.equal(activityView(new URLSearchParams(next)), view, `${query} → ${next}`);
      // Writing the same view again changes nothing: one address for one state.
      assert.equal(activityQuery(new URLSearchParams(next), {}, view), next);
    }
  }
});

test("overview presets use closed UTC days and wait for a valid clock", () => {
  assert.equal(typeof activity.activityOverviewRange, "function");
  assert.equal(activity.activityOverviewRange(0, "30d"), null);
  const range = activity.activityOverviewRange(
    Date.parse("2027-01-01T00:01:00Z"),
    "7d",
  )!;
  assert.equal(range.from, "2026-12-25");
  assert.equal(range.to, "2026-12-31");
  assert.equal(range.days, 7);
  assert.equal(range.granularity, "1d");
  const all = activity.activityOverviewRange(Date.parse("2026-11-07"), "all")!;
  assert.equal(all.from, "2015-09-30", "all history starts at the first ledger day");
  assert.equal(all.to, "2026-11-06");
  assert.equal(
    activity.activityOverviewRange(Date.parse("2026-11-07"), "1y")!.days,
    365,
  );
  assert.equal(
    activity.activityOverviewRange(Date.parse("2026-11-07"), "12d")!.days,
    30,
  );
});

test("transaction and operation overviews use their own exact counts", () => {
  assert.equal(typeof activity.activityOverviewModel, "function");
  const range = activity.activityOverviewRange(Date.parse("2026-11-07"), "7d")!;
  const data = fixture();
  const tx = activity.activityOverviewModel(data, range, "transactions");
  const ops = activity.activityOverviewModel(data, range, "operations");
  assert.equal(tx.total, "28");
  assert.equal(tx.average, "4.00");
  assert.equal(tx.success, "75.00%");
  assert.equal(ops.total, "49");
  assert.equal(ops.average, "7.00");
  assert.equal(ops.operationsPerTransaction, "1.75");
  assert.equal(ops.points[0].value, 7);
  assert.equal(tx.points[0].value, 4);
  assert.equal(ops.peak?.value, "7");
  assert.equal(tx.families[0].percentage, "100.00%");
  data.summary.operation_count = "9007199254740993";
  assert.equal(
    activity.activityOverviewModel(data, range, "operations").total,
    "9007199254740993",
  );
});

test("overview bins offset-encoded observations by their UTC day", () => {
  const range = activity.activityOverviewRange(Date.parse("2026-11-07"), "7d")!;
  const data = fixture();
  data.points[0].start = "2026-10-30T16:00:00-08:00";
  data.points[0].end = "2026-10-31T16:00:00-08:00";
  data.points[1].end = "2026-11-01T16:00:00-08:00";
  for (const [section, count] of [["transactions", "4"], ["operations", "7"]] as const) {
    const model = activity.activityOverviewModel(data, range, section);
    assert.deepEqual(model.points.map(({ exact }) => exact), Array(7).fill(count));
    assert.equal(model.covered, 7);
    assert.equal(model.peak?.date, "2026-10-31");
  }
  assert.equal(data.points[0].start, "2026-10-30T16:00:00-08:00");
});

test("gaps, incomplete days and duplicate days stay gaps and suppress full-period KPIs", () => {
  const range = activity.activityOverviewRange(Date.parse("2026-11-07"), "7d")!;
  const data = fixture();
  data.complete = false;
  data.points.splice(1, 1);
  data.points[1].state = "partial";
  data.points.push({ ...data.points[2] });
  const model = activity.activityOverviewModel(data, range, "operations");
  assert.equal(model.points.length, 7);
  assert.equal(model.points[0].value, 7);
  assert.equal(model.points[1].value, null);
  assert.equal(model.points[2].value, null);
  assert.equal(model.points[3].value, null);
  assert.equal(model.total, null);
  assert.equal(model.average, null);
  assert.equal(model.peak, null);
  assert.equal(model.families.length, 0);
});

test("zero totals and absent operation counts remain distinct", () => {
  const range = activity.activityOverviewRange(Date.parse("2026-11-07"), "7d")!;
  const data = fixture();
  data.summary.transaction_count = "0";
  data.summary.successful_transaction_count = "0";
  data.summary.operation_count = "0";
  const zero = activity.activityOverviewModel(data, range, "operations");
  assert.equal(zero.total, "0");
  assert.equal(zero.average, "0.00");
  assert.equal(zero.operationsPerTransaction, null);
  assert.equal(zero.success, "—");
  delete data.summary.operation_count;
  delete data.points[0].operation_count;
  const missing = activity.activityOverviewModel(data, range, "operations");
  assert.equal(missing.total, null);
  assert.equal(missing.points[0].value, null);
});
