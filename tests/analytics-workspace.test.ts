import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  parseRange,
  compareObservations,
  analyticsAnchor,
} from "../src/lib/analytics-model";
import { dayOffset } from "../src/lib/utc-day";

test("analytics waits for an initialized client clock instead of requesting 1969 statistics", () => {
  assert.equal(analyticsAnchor(0), null);
  assert.equal(analyticsAnchor(Number.NaN), null);
  assert.equal(analyticsAnchor(-1), null);
  const anchor = analyticsAnchor(Date.parse("2026-11-03T00:00:00Z"));
  assert.equal(anchor, "2026-11-03");
  const range = parseRange(new URLSearchParams("range=30d"), anchor!);
  assert.deepEqual([range.from, range.to], ["2026-10-04", "2026-11-02"]);
});

test("ranges align completed UTC periods and preserve validated custom URLs", () => {
  const r = parseRange(
    new URLSearchParams("range=7d&granularity=1w"),
    "2026-11-03",
  );
  assert.deepEqual(
    [r.from, r.to, r.previousFrom, r.previousTo, r.days, r.granularity],
    ["2026-10-27", "2026-11-02", "2026-10-20", "2026-10-26", 7, "1w"],
  );
  const c = parseRange(
    new URLSearchParams("range=custom&from=2026-10-05&to=2026-10-09"),
    "2026-11-03",
  );
  assert.equal(c.days, 5);
  assert.equal(c.previousTo, "2026-10-04");
  const invalid = parseRange(
    new URLSearchParams("range=custom&from=2026-02-31&to=2026-01-01"),
    "2026-11-03",
  );
  assert.equal(invalid.preset, "30d");
});

test("unlisted Analytics ranges keep the standard completed UTC window", () => {
  const anchor = "2026-11-03";
  const expected = parseRange(new URLSearchParams("range=30d&granularity=1w"), anchor);
  for (const range of ["other", "constructor", "__proto__"])
    assert.deepEqual(parseRange(new URLSearchParams({ range, granularity: "1w" }), anchor), expected);
});

test("additive activity compares equal complete periods; daily uniques use averages", () => {
  const r = parseRange(new URLSearchParams("range=7d"), "2026-11-03");
  const rows = Array.from({ length: 14 }, (_, i) => ({
    timestamp: dayOffset(r.previousFrom, i),
    value: i < 7 ? 10 : 20,
    complete: true,
  }));
  assert.equal(compareObservations(rows, r, "sum").current, 140);
  assert.equal(compareObservations(rows, r, "sum").change, 100);
  assert.equal(compareObservations(rows, r, "mean").current, 20);
  assert.equal(compareObservations(rows, r, "last").previous, 10);
});
test("partial, missing, and zero-baseline observations do not become invented growth", () => {
  const r = parseRange(new URLSearchParams("range=7d"), "2026-11-03");
  const rows = Array.from({ length: 14 }, (_, i) => ({
    timestamp: dayOffset(r.previousFrom, i),
    value: i < 7 ? 0 : 20,
    complete: true,
  }));
  assert.equal(compareObservations(rows, r, "sum").change, null);
  assert.equal(compareObservations(rows.slice(1), r, "sum").previous, null);
  rows[13].complete = false;
  assert.equal(compareObservations(rows, r, "sum").current, null);
});

test("shifted research windows preserve length and cannot enter an incomplete future day", async () => {
  const analytics = await import("../src/lib/analytics-model");
  assert.equal(typeof analytics.shiftAnalyticsWindow, "function");
  const range = parseRange(new URLSearchParams("range=7d"), "2026-11-05");
  assert.deepEqual(analytics.shiftAnalyticsWindow(range, -1, "2026-11-05"), { range: "custom", from: "2026-10-22", to: "2026-10-28", day: null });
  assert.equal(analytics.shiftAnalyticsWindow(range, 1, "2026-11-05"), null);
  const older = parseRange(new URLSearchParams("range=custom&from=2026-10-22&to=2026-10-28"), "2026-11-05");
  assert.equal(analytics.shiftAnalyticsWindow(older, 1, "2026-11-05")?.to, "2026-11-04");
});
test("all visualizations share complete daily values, preserving missing and partial gaps", async () => {
  const analytics = await import("../src/lib/analytics-model");
  assert.equal(typeof analytics.analyticsDailySeries, "function");
  const range = parseRange(new URLSearchParams("range=custom&from=2026-11-01&to=2026-11-03"), "2026-11-05");
  const points = analytics.analyticsDailySeries([
    { timestamp: "2026-11-01", value: "12.125", complete: true },
    { timestamp: "2026-11-02", value: "99", complete: false },
    { timestamp: "2026-10-29", value: "0", complete: true },
  ], range);
  assert.deepEqual(points.map(p => p.value), [12.125, null, null]);
  assert.equal(points[0].previous, 0);
});
test("evidence never substitutes a previous day's contributors for the selected day", async () => {
  const analytics = await import("../src/lib/analytics-model");
  assert.equal(typeof analytics.analyticsEvidenceRow, "function");
  const rows = [{ timestamp: "2026-11-01T00:00:00Z", breakdown: [{ value: "100" }] }];
  assert.equal(analytics.analyticsEvidenceRow(rows, "2026-11-02"), undefined);
  assert.equal(analytics.analyticsEvidenceRow(rows, "2026-11-01"), rows[0]);
});

test("analytical windows include leap days and support history beyond ten years", () => {
  const ten = parseRange(new URLSearchParams("range=10y"), "2026-11-05");
  assert.deepEqual([ten.from, ten.to, ten.days, ten.granularity], ["2016-11-05", "2026-11-04", 3652, "1mo"]);
  const custom = parseRange(new URLSearchParams("range=custom&from=2016-11-05&to=2026-11-04"), "2026-11-05");
  assert.equal(custom.days, 3652);
  assert.equal(parseRange(new URLSearchParams("range=custom&from=2015-09-30&to=2026-11-04"), "2026-11-05").preset, "custom");
  const all = parseRange(new URLSearchParams("range=all"), "2026-11-05");
  assert.deepEqual([all.from, all.to, all.granularity], ["2015-09-30", "2026-11-04", "1mo"]);
});
test("long analytical history reads bounded date pages without losing comparison records", async () => {
  const analytics = await import("../src/lib/analytics-model");
  assert.equal(typeof analytics.loadAnalyticsHistory, "function");
  const all = Array.from({ length: 2400 }, (_, i) => ({ timestamp: dayOffset("2026-11-04", -i), value: String(i), complete: true }));
  const paths: string[] = [];
  const rows = await analytics.loadAnalyticsHistory("payments/direct", "2026-11-04", dayOffset("2026-11-04", -2100), async path => {
    paths.push(path); const u = new URL(path, "https://test.invalid");
    return { _embedded: { records: all.filter(r => r.timestamp < u.searchParams.get("before")!).slice(0, Number(u.searchParams.get("limit"))) } };
  });
  assert.equal(paths.length, 3);
  assert.equal(rows._embedded.records.length, 2101);
  assert.equal(rows._embedded.records.at(-1)?.timestamp, dayOffset("2026-11-04", -2100));
});

test("short history pages with continuation metadata do not truncate long research windows", async () => {
  const { loadAnalyticsHistory } = await import("../src/lib/analytics-model");
  const all = Array.from({ length: 240 }, (_, i) => ({ timestamp: dayOffset("2026-11-04", -i), value: "1", complete: true }));
  let calls = 0;
  const data = await loadAnalyticsHistory("payments/direct", "2026-11-04", dayOffset("2026-11-04", -199), async path => {
    calls++; const before = new URL(path, "https://test.invalid").searchParams.get("before")!;
    return { _embedded: { records: all.filter(r => r.timestamp < before).slice(0, 120) }, _links: { next: { href: "https://pubnet.stellarchain.io/statistics/payments/direct?cursor=older" } } };
  });
  assert.equal(calls, 2);
  assert.equal(data._embedded.records.length, 200);
});

test("long history follows the provider cursor when older storage requires it", async () => {
  const { loadAnalyticsHistory } = await import("../src/lib/analytics-model");
  let calls = 0;
  const data = await loadAnalyticsHistory("payments/direct", "2026-11-04", "2026-11-01", async path => {
    calls++; const u = new URL(path, "https://test.invalid");
    if (calls === 1) return { _embedded: { records: [{ timestamp: "2026-11-04", value: "1" }, { timestamp: "2026-11-03", value: "2" }] }, _links: { next: { href: "https://pubnet.stellarchain.io/statistics/payments/direct?cursor=2026-11-03T00%3A00%3A00Z" } } };
    return { _embedded: { records: u.searchParams.get("cursor") ? [{ timestamp: "2026-11-02", value: "3" }, { timestamp: "2026-11-01", value: "4" }] : [] } };
  });
  assert.equal(data._embedded.records.length, 4);
});

test("repeated daily history buckets leave a gap in either response order", async () => {
  const { loadAnalyticsHistory } = await import("../src/lib/analytics-model");
  const first = { timestamp: "2026-11-04T00:00:00Z", value: "10", complete: true };
  const conflict = { ...first, value: "30" };
  const neighbor = { timestamp: "2026-11-03T00:00:00Z", value: "20", complete: true };
  const repeated = [first, first, conflict];
  for (const order of [repeated, repeated.toReversed()]) {
    const data = await loadAnalyticsHistory("markets/vwap", "2026-11-04", "2026-10-31", async () =>
      ({ _embedded: { records: [...order, neighbor] } }));
    assert.deepEqual(data._embedded.records, [neighbor]);
  }
});

test("daily history groups equivalent UTC boundaries and preserves exact range limits", async () => {
  const { loadAnalyticsHistory } = await import("../src/lib/analytics-model");
  const rows = [
    { timestamp: "2026-11-04T00:00:00Z", value: "10", complete: true },
    { timestamp: "2026-11-03T23:00:00-01:00", value: "30", complete: true },
    { timestamp: "2026-11-02T23:00:00-01:00", value: "20", complete: true },
  ];
  const load = (records: typeof rows) => loadAnalyticsHistory("markets/vwap", "2026-11-04", "2026-11-01",
    async () => ({ _embedded: { records } }));
  const data = await load(rows);
  assert.deepEqual(data._embedded.records, [{ ...rows[2], timestamp: "2026-11-03T00:00:00Z" }]);
  await assert.rejects(load([{ ...rows[0], timestamp: "2026-11-04T08:00:00Z" }]), /inconsistent history page/);
  await assert.rejects(load([{ ...rows[0], timestamp: "2026-11-04T00:00:00.0000001Z" }]), /inconsistent history page/);
});
