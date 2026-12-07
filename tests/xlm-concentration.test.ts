import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeXlmConcentration, xlmConcentrationPath, xlmConcentrationTrend, type XlmConcentrationSeries } from "../src/lib/xlm-concentration";

const tier = (top_n: number, pct: number) => ({
  top_n,
  holders: top_n,
  balance_stroops: String(top_n * 1_000_000_000),
  balance_xlm: `${top_n * 100}.0000000`,
  share_bps: Math.round(pct * 100),
  share_pct: pct,
});

const monthRow = (month: string, label: string, status: "measured" | "provisional", complete: boolean) => ({
  month,
  label,
  status,
  complete,
  reason: complete ? null : "Month end still open",
  snapshot_ledger: 65822719,
  snapshot_closed_at: "2026-12-04T12:00:00Z",
  circulating_stroops: "300000000000000000",
  circulating_xlm: "30000000000.0000000",
  burn_account_stroops: "0",
  fee_pool_stroops: "1000000",
  funded_accounts: 8500000,
  contract_balances: 12000,
  source: "orion-account-state",
  top_10: tier(10, 41.25),
  top_100: tier(100, 62.5),
  top_1000: tier(1000, 81.75),
});

test("xlmConcentrationPath clamps requested months between 1 and 36", () => {
  assert.equal(xlmConcentrationPath(12), "/statistics/accounts/xlm-concentration?months=12");
  assert.equal(xlmConcentrationPath(0), "/statistics/accounts/xlm-concentration?months=1");
  assert.equal(xlmConcentrationPath(99), "/statistics/accounts/xlm-concentration?months=36");
});

test("decodeXlmConcentration handles measured, provisional, empty, and invalid payloads", () => {
  const valid = decodeXlmConcentration({
    _embedded: {
      records: [
        monthRow("2026-11", "Nov 2026", "measured", true),
        monthRow("2026-12", "Dec 2026", "provisional", false),
      ],
    },
    coverage: {
      complete: false,
      measured_months: 11,
      provisional_months: 1,
      minimum_ledger: 60000000,
      valid_through: 65822719,
      missing_months: [],
      missing_ranges: [],
      observed_at: "2026-12-04T12:00:00Z",
      reason: "Includes open month",
      source: "orion-account-state",
    },
  });
  assert.equal(valid.records.length, 2);
  assert.equal(valid.records[0].status, "measured");
  assert.equal(valid.records[1].status, "provisional");
  assert.equal(valid.coverage.complete, false);

  const empty = decodeXlmConcentration({
    _embedded: { records: [] },
    coverage: {
      complete: true,
      measured_months: 0,
      provisional_months: 0,
      minimum_ledger: 0,
      valid_through: 0,
      observed_at: "2026-12-04T12:00:00Z",
      source: "orion-account-state",
    },
  });
  assert.equal(empty.records.length, 0);

  assert.throws(() => decodeXlmConcentration({ _embedded: { records: [{ month: "bad" }] } }), /invalid XLM concentration/i);
});

// The chart: a month is drawn only when Orion measured it.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
type Status = "measured" | "provisional" | "missing" | "pending_backfill";
const month = (id: string, status: Status, share: number) => ({
  ...monthRow(id, `${MONTHS[Number(id.slice(5)) - 1]} ${id.slice(0, 4)}`, status as "measured", status === "measured"),
  // An unmeasured row arrives with placeholder numbers; they must never be read.
  snapshot_ledger: status === "measured" || status === "provisional" ? 65000000 + Number(id.slice(5)) : 0,
  top_100: tier(100, share),
});
const series = (records: ReturnType<typeof month>[], coverage: Record<string, unknown> = {}): XlmConcentrationSeries => decodeXlmConcentration({
  _embedded: { records },
  coverage: {
    complete: true, measured_months: records.length, provisional_months: 0, minimum_ledger: 60000000, valid_through: 65822719,
    missing_months: [], missing_ranges: [], observed_at: "2026-12-04T12:00:00Z", reason: null, source: "orion-account-state", ...coverage,
  },
});
const shares = (trend: ReturnType<typeof xlmConcentrationTrend>) => trend.slots.map(slot => slot?.share ?? null);

test("a fully measured window is drawn whole and compared end to end", () => {
  const trend = xlmConcentrationTrend(series([month("2026-09", "measured", 74), month("2026-10", "measured", 73.5), month("2026-11", "measured", 73)]), "top_100");
  assert.deepEqual(shares(trend), [74, 73.5, 73]);
  assert.equal(trend.first?.label, "Sep 2026");
  assert.equal(trend.latest?.label, "Nov 2026");
  assert.equal(trend.change, -1);
  assert.deepEqual([trend.measured, trend.provisional, trend.gaps.length, trend.partial], [3, 0, 0, false]);
  assert.equal(trend.coverage, "3 monthly snapshots");
  assert.equal(trend.note, "");
});

test("the open month is drawn as provisional and named as such", () => {
  const trend = xlmConcentrationTrend(series(
    [month("2026-10", "measured", 73.9), month("2026-11", "measured", 73.3), month("2026-12", "provisional", 72.9)],
    { complete: false, provisional_months: 1, reason: "provisional_open_month" },
  ), "top_100");
  assert.deepEqual(trend.slots.map(slot => slot?.provisional), [false, false, true]);
  assert.equal(trend.latest?.label, "Dec 2026");
  assert.deepEqual([trend.measured, trend.provisional, trend.partial], [2, 1, false]);
  assert.equal(trend.coverage, "3 monthly snapshots");
  assert.equal(trend.note, "Dec 2026 is provisional");
});

test("a month without a measurement is a gap: not plotted, not compared, and counted", () => {
  const trend = xlmConcentrationTrend(series(
    [month("2026-08", "measured", 74), month("2026-09", "missing", 0), month("2026-10", "measured", 73), month("2026-11", "measured", 72.5)],
    { complete: false, reason: "partial_history_coverage" },
  ), "top_100");
  // The zero that rode along with the missing month never becomes a point.
  assert.deepEqual(shares(trend), [74, null, 73, 72.5]);
  assert.deepEqual(trend.gaps, ["Sep 2026"]);
  assert.equal(trend.partial, true);
  assert.equal(trend.coverage, "3 of 4 months measured");
  assert.equal(trend.note, "1 month not measured");
  assert.equal(trend.change, -1.5);
});

test("the latest and first figures skip unmeasured months at either end", () => {
  const trend = xlmConcentrationTrend(series(
    [month("2026-08", "missing", 0), month("2026-09", "measured", 74), month("2026-10", "measured", 73), month("2026-11", "missing", 0)],
    { complete: false },
  ), "top_100");
  assert.equal(trend.first?.label, "Sep 2026");
  assert.equal(trend.latest?.label, "Oct 2026");
  assert.equal(trend.latest?.share, 73);
  assert.equal(trend.change, -1);
  assert.equal(trend.note, "2 months not measured");
});

test("a status this explorer does not know is a gap, not a measurement", () => {
  const trend = xlmConcentrationTrend(series([month("2026-10", "measured", 73), month("2026-11", "pending_backfill", 99)], { complete: false }), "top_100");
  assert.deepEqual(shares(trend), [73, null]);
  assert.equal(trend.latest?.share, 73);
});

test("months Orion lists as missing, or leaves out of the window, are gaps too", () => {
  const listed = xlmConcentrationTrend(series(
    [month("2026-09", "measured", 74), month("2026-11", "measured", 73)], { complete: false, missing_months: ["2026-10", "2026-12"] },
  ), "top_100");
  assert.deepEqual(shares(listed), [74, null, 73, null]);
  assert.deepEqual(listed.gaps, ["2026-10", "2026-12"]);
  // A month skipped without being listed still leaves its place empty.
  const skipped = xlmConcentrationTrend(series([month("2026-08", "measured", 75), month("2026-11", "measured", 73)], { complete: false }), "top_100");
  assert.deepEqual(shares(skipped), [75, null, null, 73]);
  assert.equal(skipped.coverage, "2 of 4 months measured");
});

test("records are read in calendar order whatever order they arrive in, across a year boundary", () => {
  const trend = xlmConcentrationTrend(series([month("2027-01", "measured", 72), month("2026-11", "measured", 74), month("2026-12", "measured", 73)]), "top_100");
  assert.deepEqual(trend.slots.map(slot => slot?.month), ["2026-11", "2026-12", "2027-01"]);
  assert.equal(trend.change, -2);
});

test("one measured month has no change, and none has no figure at all", () => {
  const one = xlmConcentrationTrend(series([month("2026-11", "measured", 73)]), "top_100");
  assert.equal(one.change, null);
  assert.equal(one.latest?.share, 73);
  const none = xlmConcentrationTrend(series([month("2026-10", "missing", 0), month("2026-11", "missing", 0)], { complete: false }), "top_100");
  assert.equal(none.latest, null);
  assert.equal(none.first, null);
  assert.equal(none.change, null);
  assert.equal(none.coverage, "0 of 2 months measured");
  const empty = xlmConcentrationTrend(series([]), "top_100");
  assert.deepEqual([empty.slots.length, empty.latest, empty.coverage, empty.note], [0, null, "", ""]);
});

test("incomplete coverage that no month explains is still stated as partial", () => {
  const ranges = xlmConcentrationTrend(series(
    [month("2026-10", "measured", 73.9), month("2026-11", "measured", 73.3)],
    { complete: false, missing_ranges: [{ from_ledger: 61000000, to_ledger: 61000500 }] },
  ), "top_100");
  assert.equal(ranges.partial, true);
  assert.equal(ranges.note, "Coverage is partial");
});

test("each tier reads its own share from the same months", () => {
  const data = series([month("2026-10", "measured", 73.9), month("2026-11", "measured", 73.3)]);
  assert.deepEqual(shares(xlmConcentrationTrend(data, "top_10")), [41.25, 41.25]);
  assert.deepEqual(shares(xlmConcentrationTrend(data, "top_1000")), [81.75, 81.75]);
  assert.equal(xlmConcentrationTrend(data, "top_100").latest?.holders, 100);
});
