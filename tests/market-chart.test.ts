import { test } from "node:test";
import assert from "node:assert/strict";
import { CHART_MIN_BARS, chartClamp, chartFit, chartIndexAt, chartPan, chartPriceRange, chartTicks, chartTimeLabels, chartTimeText, chartVisibleRange, chartZoom } from "../src/lib/market-chart";

const day = (open: number, close: number, low: number, high: number) => ({ open, close, low, high });
const DAY = 86400000, FIVE_MINUTES = 300000;
const grid = (from: string, count: number, step = DAY) => Array.from({ length: count }, (_, index) => Date.parse(from) + index * step);

test("fitting shows every bar plus a right offset, and few bars still get the minimum window", () => {
  assert.deepEqual(chartFit(30), { from: -0.5, to: 32.5 });
  assert.deepEqual(chartFit(2), { from: -0.5, to: CHART_MIN_BARS - 0.5 });
  assert.deepEqual(chartFit(0), { from: -0.5, to: CHART_MIN_BARS - 0.5 });
});

test("the window never pans past either edge or zooms beyond all bars or below the minimum", () => {
  assert.deepEqual(chartClamp({ from: -10, to: 10 }, 100), { from: -0.5, to: 19.5 });
  assert.deepEqual(chartClamp({ from: 95, to: 115 }, 100), { from: 82.5, to: 102.5 });
  assert.deepEqual(chartClamp({ from: -50, to: 500 }, 100), { from: -0.5, to: 102.5 });
  assert.deepEqual(chartClamp({ from: 10, to: 11 }, 100), { from: 10, to: 18 });
});

test("zoom keeps the position under the pointer in place, and pan moves by bars", () => {
  const zoomed = chartZoom({ from: 0, to: 100 }, 0.5, 0.25, 1000);
  assert.deepEqual(zoomed, { from: 12.5, to: 62.5 });
  assert.equal((25 - zoomed.from) / (zoomed.to - zoomed.from), 0.25);
  assert.deepEqual(chartZoom({ from: 0, to: 100 }, 100, 0.5, 1000), chartFit(1000));
  assert.deepEqual(chartPan({ from: 0, to: 10 }, 5, 100), { from: 5, to: 15 });
  assert.deepEqual(chartPan({ from: 0, to: 10 }, -50, 100), { from: -0.5, to: 9.5 });
});

test("pointer positions map to the nearest bar inside the data", () => {
  const view = { from: -0.5, to: 9.5 };
  assert.equal(chartIndexAt(0, view, 100, 10), 0);
  assert.equal(chartIndexAt(50, view, 100, 10), 5);
  assert.equal(chartIndexAt(100, view, 100, 10), 9);
  assert.equal(chartIndexAt(-40, view, 100, 10), 0);
  assert.equal(chartIndexAt(10, view, 100, 0), -1);
  assert.equal(chartIndexAt(10, view, 0, 10), -1);
});

test("the price range follows visible bars: candles skip outlier wicks, lines follow closes", () => {
  const bars = [day(7.4, 7.5, 7.3, 7.6), day(7.5, 7.6, 7.45, 7.7), day(7.6, 7.55, 7.5, 7.65), day(7.55, 7.7, 7.5, 7.8), day(7.6, 7.65, 2, 7.7), null];
  const all = { from: -0.5, to: 8.5 };
  const candles = chartPriceRange(bars, all, "candles")!;
  assert.ok(candles.min > 6 && candles.max === 7.8, JSON.stringify(candles));
  assert.deepEqual(chartPriceRange(bars, all, "area"), { min: 7.5, max: 7.7 });
  // Only bars centred in the window count.
  assert.deepEqual(chartPriceRange(bars, { from: 1.6, to: 3.4 }, "area"), { min: 7.55, max: 7.7 });
  // A flat window gets a visible band rather than a zero range.
  assert.deepEqual(chartPriceRange([day(2, 2, 2, 2), day(2, 2, 2, 2)], all, "area"), { min: 1.98, max: 2.02 });
  assert.equal(chartPriceRange([null, null], all, "candles"), null);
  assert.equal(chartPriceRange([], all, "area"), null);
});

test("axis ticks use nice steps inside the range without floating-point noise", () => {
  assert.deepEqual(chartTicks(5.57, 8.89, 400), [6, 6.5, 7, 7.5, 8, 8.5]);
  assert.deepEqual(chartTicks(0, 10, 160), [0, 2.5, 5, 7.5, 10]);
  assert.deepEqual(chartTicks(0.1, 0.35, 200), [0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
  assert.deepEqual(chartTicks(1.0000001, 1.0000009, 200), [1.0000002, 1.0000004, 1.0000006, 1.0000008]);
  for (const [min, max, pixels] of [[1, 1, 100], [2, 1, 100], [Number.NaN, 1, 100], [0, 1, 0]]) assert.deepEqual(chartTicks(min, max, pixels), []);
});

test("time labels prefer years, then months, then regular days, never closer than the gap", () => {
  const month = grid("2026-10-26T00:00:00Z", 30), view = chartFit(month.length);
  const labels = chartTimeLabels(month, DAY, view, 900);
  assert.deepEqual(labels.map(label => label.text), ["28", "Nov", "4", "7", "10", "13", "16", "19", "22"]);
  const spacing = 900 / (view.to - view.from), xs = labels.map(label => (label.index - view.from) * spacing);
  xs.slice(1).forEach((x, index) => assert.ok(x - xs[index] >= 64));
  // Zoomed out over a decade, only years fit.
  const decade = grid("2016-01-01T00:00:00Z", 4018);
  assert.deepEqual(chartTimeLabels(decade, DAY, chartFit(decade.length), 800).map(label => label.text), ["2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"]);
  assert.deepEqual(chartTimeLabels([], DAY, view, 900), []);
  assert.deepEqual(chartTimeLabels(month, DAY, view, 0), []);
  assert.deepEqual(chartTimeLabels(month, 0, view, 900), []);
});

test("5-minute buckets label regular hours and mark the UTC day boundary with its date", () => {
  const evening = grid("2026-11-24T18:00:00Z", 144, FIVE_MINUTES);
  const labels = chartTimeLabels(evening, FIVE_MINUTES, chartFit(evening.length), 900);
  assert.deepEqual(labels.map(label => label.text), ["18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "Nov 25", "01:00", "02:00", "03:00", "04:00", "05:00"]);
  // A full week at the same width keeps every date, with noon marks where 12 hours clear the gap.
  const week = grid("2026-11-18T00:00:00Z", 2016, FIVE_MINUTES);
  assert.deepEqual(chartTimeLabels(week, FIVE_MINUTES, chartFit(week.length), 900).map(label => label.text), ["Nov 18", "12:00", "Nov 19", "12:00", "Nov 20", "12:00", "Nov 21", "12:00", "Nov 22", "12:00", "Nov 23", "12:00", "Nov 24", "12:00"]);
  assert.deepEqual(chartTimeLabels(week, FIVE_MINUTES, chartFit(week.length), 600).map(label => label.text), ["Nov 18", "Nov 19", "Nov 20", "Nov 21", "Nov 22", "Nov 23", "Nov 24"]);
});

test("crosshair times and visible ranges follow the bucket grid", () => {
  assert.equal(chartTimeText(Date.UTC(2026, 10, 24), DAY), "2026-11-24");
  assert.equal(chartTimeText(Date.UTC(2026, 10, 24, 13, 45), FIVE_MINUTES), "2026-11-24 13:45");
  assert.deepEqual(chartVisibleRange(chartFit(30), 30), { first: 0, last: 29 });
  assert.deepEqual(chartVisibleRange({ from: 4.6, to: 9.4 }, 30), { first: 5, last: 9 });
  assert.equal(chartVisibleRange({ from: 4.6, to: 4.9 }, 30), null);
  assert.equal(chartVisibleRange(chartFit(0), 0), null);
});
