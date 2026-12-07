import { test } from "node:test";
import assert from "node:assert/strict";
import * as breakdown from "../src/lib/analytics-breakdown";
import { analyticsDailySeries, groupObservations, parseRange } from "../src/lib/analytics-model";

const range = parseRange(new URLSearchParams("range=custom&from=2026-10-30&to=2026-11-04&granularity=1w"), "2026-11-05");
const daily = analyticsDailySeries([
  { timestamp: "2026-10-30", value: 10 }, { timestamp: "2026-10-31", value: 20 },
  { timestamp: "2026-11-01", value: 30 }, { timestamp: "2026-11-02", value: 40 },
  { timestamp: "2026-11-03", value: 50 }, { timestamp: "2026-11-04", value: 60 },
  ...[1, 2, 3, 4, 5, 6].map((value, index) => ({ timestamp: "2026-10-" + (24 + index), value })),
], range);

test("period breakdown matches the plotted values and clips edge weeks to their actual coverage", () => {
  const rows = breakdown.analyticsPeriodRows(daily, range, "sum", "1w");
  assert.deepEqual(rows.map(row => [row.date, row.from, row.to, row.value, row.previous, row.change]), [
    ["2026-10-26", "2026-10-30", "2026-11-01", 60, 6, 900],
    ["2026-11-02", "2026-11-02", "2026-11-04", 150, 15, 900],
  ]);
  assert.deepEqual(rows.map(row => [row.previousFrom, row.previousTo]), [["2026-10-24", "2026-10-26"], ["2026-10-27", "2026-10-29"]]);
  assert.deepEqual(rows.map(row => row.value), groupObservations(daily, "1w", "sum").map(row => row.value));
  assert.equal(breakdown.findAnalyticsPeriod(rows, "2026-10-31")?.date, "2026-10-26");
  assert.equal(breakdown.findAnalyticsPeriod(rows, "2026-10-26")?.date, "2026-10-26");
  assert.equal(breakdown.findAnalyticsPeriod(rows, "2026-10-25"), undefined);
  assert.equal(breakdown.findAnalyticsPeriod(rows, "invalid"), undefined);
});

test("monthly tables preserve metric aggregation, missing values and undefined zero-baseline changes", () => {
  const mean = breakdown.analyticsPeriodRows(daily, range, "mean", "1mo");
  assert.deepEqual(mean.map(row => [row.from, row.to, row.value, row.previous]), [
    ["2026-10-30", "2026-10-31", 15, 1.5], ["2026-11-01", "2026-11-04", 45, 4.5],
  ]);
  assert.deepEqual(breakdown.analyticsPeriodRows(daily, range, "last", "1w").map(row => row.value), [30, 60]);
  const gaps = daily.map((point, index) => ({ ...point, value: index === 1 ? null : point.value, previous: 0 }));
  const rows = breakdown.analyticsPeriodRows(gaps, range, "sum", "1w");
  assert.equal(rows[0].value, null);
  assert.equal(rows[0].change, null);
  assert.equal(rows[1].previous, 0);
  assert.equal(rows[1].change, null);
});

test("highlights compare adjacent complete days only and never invent a percentage from zero", () => {
  const points = [0, 20, null, 100, 50, 150].map((value, index) => ({ date: "2026-11-0" + (index + 1), value }));
  const summary = breakdown.analyticsDailyHighlights(points);
  assert.equal(summary.highest?.date, "2026-11-06");
  assert.equal(summary.lowest?.value, 0);
  assert.equal(summary.move?.date, "2026-11-06");
  assert.equal(summary.move?.previousDate, "2026-11-05");
  assert.equal(summary.move?.change, 200);
  assert.equal(summary.completeDays, 5);
  assert.equal(breakdown.analyticsDailyHighlights(points.slice(0, 4)).move, null);
  assert.deepEqual(breakdown.analyticsDailyHighlights([{ date: "2026-11-01", value: null }]), { highest: null, lowest: null, move: null, completeDays: 0 });
  assert.equal(breakdown.analyticsDailyHighlights([{ date: "2026-11-01", value: 1 }, { date: "2026-11-03", value: 8 }]).move, null);
});

test("selected-period highlights exclude the overlaid comparison series and retain the sign of daily changes", () => {
  const summary = breakdown.analyticsDailyHighlights([
    { date: "2026-11-01", value: 100, previous: 10000 },
    { date: "2026-11-02", value: 80, previous: 20000 },
    { date: "2026-11-03", value: 8, previous: 30000 },
  ]);
  assert.equal(summary.highest?.value, 100);
  assert.equal(summary.lowest?.value, 8);
  assert.equal(summary.move?.date, "2026-11-03");
  assert.equal(summary.move?.change, -90);
});

test("monthly highlights select the plotted monthly average rather than a hidden daily spike", () => {
  assert.equal(typeof breakdown.analyticsPeriodHighlights, "function");
  const range = parseRange(new URLSearchParams("range=custom&from=2025-07-01&to=2025-10-31&granularity=1mo"), "2026-11-05");
  const records = Array.from({ length: range.days }, (_, i) => {
    const date = new Date(Date.UTC(2025, 6, 1 + i)).toISOString().slice(0, 10);
    const month = date.slice(5, 7);
    return { timestamp: date, value: date === "2025-07-12" ? 370000 : month === "07" ? 80000 : month === "08" ? 100000 : month === "09" ? 170000 : 210000 };
  });
  const daily = analyticsDailySeries(records, range);
  const periods = breakdown.analyticsPeriodRows(daily, range, "mean", "1mo");
  const result = breakdown.analyticsPeriodHighlights(periods);
  assert.equal(breakdown.analyticsDailyHighlights(daily).highest?.value, 370000);
  assert.equal(result.highest?.date, "2025-10-01");
  assert.equal(result.highest?.value, 210000);
  assert.equal(result.lowest?.date, "2025-07-01");
  assert.equal(result.move?.period.date, "2025-09-01");
  assert.equal(result.move?.previous.date, "2025-08-01");
  assert.equal(result.move?.change, 70);
});

test("interval highlights do not bridge missing periods, divide by zero or compare clipped edge months", () => {
  assert.equal(typeof breakdown.analyticsPeriodHighlights, "function");
  const range = parseRange(new URLSearchParams("range=custom&from=2026-01-01&to=2026-05-02&granularity=1mo"), "2026-11-05");
  const records = Array.from({ length: range.days }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    return { timestamp: date, value: ({ "01": 0, "02": null, "03": 100, "04": 200, "05": 10000 } as Record<string, number | null>)[date.slice(5, 7)] };
  });
  const periods = breakdown.analyticsPeriodRows(analyticsDailySeries(records, range), range, "mean", "1mo");
  assert.equal(periods.at(-1)?.partial, true);
  assert.equal(periods[0].partial, false);
  const result = breakdown.analyticsPeriodHighlights(periods);
  // May is plotted, but it covers 1–2 May only: it is not a month, so April is the highest month.
  assert.equal(result.highest?.date, "2026-04-01");
  assert.equal(result.highest?.value, 200);
  assert.equal(result.lowest?.value, 0);
  assert.equal(result.completePeriods, 3);
  assert.equal(result.partialPeriods, 1);
  assert.equal(result.move?.period.date, "2026-04-01");
  assert.equal(result.move?.change, 100);
  assert.equal(breakdown.analyticsPeriodHighlights(periods.slice(0, 3)).move, null);
  assert.deepEqual(breakdown.analyticsPeriodHighlights([]), { highest: null, lowest: null, move: null, completePeriods: 0, partialPeriods: 0 });
});

test("a period the selected range clips is never the highest or the lowest", () => {
  // 30 Oct – 15 Nov 2026 in weeks: Fri–Sun (clipped at the start), two full weeks, none clipped at the end.
  const range = parseRange(new URLSearchParams("range=custom&from=2026-10-30&to=2026-11-15&granularity=1w"), "2026-11-20");
  const records = Array.from({ length: range.days }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 9, 30 + i)).toISOString().slice(0, 10), value: 10 }));
  const sums = breakdown.analyticsPeriodRows(analyticsDailySeries(records, range), range, "sum", "1w");
  assert.deepEqual(sums.map(row => [row.from, row.to, row.value, row.partial]), [
    ["2026-10-30", "2026-11-01", 30, true], ["2026-11-02", "2026-11-08", 70, false], ["2026-11-09", "2026-11-15", 70, false],
  ]);
  const result = breakdown.analyticsPeriodHighlights(sums);
  // Three days of a week total less than any full week; that is the clip, not the week.
  assert.equal(result.lowest?.from, "2026-11-09");
  assert.equal(result.lowest?.value, 70);
  assert.equal(result.highest?.value, 70);
  assert.deepEqual([result.completePeriods, result.partialPeriods], [2, 1]);
});

test("a period still open at the end of the range is not ranked either", () => {
  // 2–19 Nov 2026: two full weeks, then Mon–Thu of a week that has not ended, with the busiest days.
  const range = parseRange(new URLSearchParams("range=custom&from=2026-11-02&to=2026-11-19&granularity=1w"), "2026-11-20");
  const records = Array.from({ length: range.days }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10), value: i < 14 ? 10 : 1000 }));
  const means = breakdown.analyticsPeriodRows(analyticsDailySeries(records, range), range, "mean", "1w");
  assert.deepEqual(means.map(row => [row.to, row.value, row.partial]), [["2026-11-08", 10, false], ["2026-11-15", 10, false], ["2026-11-19", 1000, true]]);
  const result = breakdown.analyticsPeriodHighlights(means);
  assert.equal(result.highest?.value, 10);
  // The only move is between the two full weeks; the open week's +9,900% is not one.
  assert.deepEqual([result.move?.period.date, result.move?.change], ["2026-11-09", 0]);
  assert.deepEqual([result.completePeriods, result.partialPeriods], [2, 1]);
});

test("a range with no full period ranks nothing, and a partial period without a value is not counted", () => {
  // Wed–Fri inside one week.
  const range = parseRange(new URLSearchParams("range=custom&from=2026-11-04&to=2026-11-06&granularity=1w"), "2026-11-20");
  const records = [4, 5, 6].map(day => ({ timestamp: `2026-11-0${day}`, value: day }));
  const only = breakdown.analyticsPeriodHighlights(breakdown.analyticsPeriodRows(analyticsDailySeries(records, range), range, "sum", "1w"));
  assert.deepEqual(only, { highest: null, lowest: null, move: null, completePeriods: 0, partialPeriods: 1 });
  const unobserved = breakdown.analyticsPeriodHighlights(breakdown.analyticsPeriodRows(analyticsDailySeries(records.slice(1), range), range, "sum", "1w"));
  assert.deepEqual(unobserved, { highest: null, lowest: null, move: null, completePeriods: 0, partialPeriods: 0 });
});

test("daily rows are whole days and are all ranked", () => {
  const range = parseRange(new URLSearchParams("range=custom&from=2026-11-02&to=2026-11-05&granularity=1d"), "2026-11-20");
  const records = [3, 9, 1, 5].map((value, i) => ({ timestamp: `2026-11-0${2 + i}`, value }));
  const rows = breakdown.analyticsPeriodRows(analyticsDailySeries(records, range), range, "sum", "1d");
  assert.equal(rows.some(row => row.partial), false);
  const result = breakdown.analyticsPeriodHighlights(rows);
  assert.deepEqual([result.highest?.date, result.lowest?.date, result.completePeriods, result.partialPeriods], ["2026-11-03", "2026-11-04", 4, 0]);
});
