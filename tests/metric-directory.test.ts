import { test } from "node:test";
import assert from "node:assert/strict";
import * as directory from "../src/lib/metric-directory";
import type { Metric } from "../src/lib/explorer-discovery";

const scalar: Metric = { id: "contracts/resource-fees", category: "contracts", metric: "resource-fees", key: "resource_fees", unit: "stroops", dimensions: [] };
const pair: Metric = { id: "markets/vwap", category: "markets", metric: "vwap", key: "vwap", unit: "price", dimensions: ["base_asset", "counter_asset"] };

test("directory fields follow the catalog, including new scalar metrics, without loading dimensional arrays in category reads", () => {
  assert.equal(typeof directory.directoryScalarFields, "function");
  assert.equal(directory.directoryScalarFields([scalar, pair, { ...scalar, key: "active" }, scalar]), "active,resource_fees");
});

test("scalar previews keep complete UTC dates, exact raw values, zeroes and missing gaps", () => {
  assert.equal(typeof directory.metricDirectoryPreview, "function");
  const preview = directory.metricDirectoryPreview(scalar, [
    { timestamp: "2026-11-05", resource_fees: "999", complete: false },
    { timestamp: "2026-11-04", resource_fees: "44449280341", complete: true },
    { timestamp: "2026-11-03", resource_fees: "100", complete: false },
    { timestamp: "2026-11-02", resource_fees: "0", complete: true },
    { timestamp: "2026-11-01", resource_fees: "", complete: true },
  ], "2026-11-05", "category");
  assert.equal(preview.points.length, 30);
  assert.equal(preview.latest?.date, "2026-11-04");
  assert.equal(preview.latest?.exact, "44449280341");
  assert.deepEqual(preview.points.slice(-4).map(point => point.value), [null, 0, null, 44449280341]);
});

test("breakdown previews retain one complete series identity rather than adding assets or switching to each day's first pair", () => {
  assert.equal(typeof directory.metricDirectoryPreview, "function");
  const preview = directory.metricDirectoryPreview(pair, [
    { timestamp: "2026-11-04", complete: true, breakdown: [{ base_asset: "USDC:issuer-a", counter_asset: "native", value: "6.0788968" }, { base_asset: "USDC:issuer-b", counter_asset: "native", value: "1000" }] },
    { timestamp: "2026-11-03", complete: true, breakdown: [{ base_asset: "USDC:issuer-b", counter_asset: "native", value: "900" }, { counter_asset: "native", base_asset: "USDC:issuer-a", value: "6.1" }] },
    { timestamp: "2026-11-02", complete: true, breakdown: [{ base_asset: "USDC:issuer-b", counter_asset: "native", value: "800" }] },
  ], "2026-11-05", "metric");
  assert.equal(preview.series?.identity.includes("issuer-a"), true);
  assert.deepEqual(preview.points.slice(-3).map(point => point.value), [null, 6.1, 6.0788968]);
  assert.equal(preview.latest?.exact, "6.0788968");
  assert.equal(directory.metricDirectoryPreview(scalar, [], "2026-11-05", "category").latest, null);
});

// The directory's change pill: the latest day against the UTC day before it, by date.
const days = (values: Record<string, string | { value: string; complete: boolean }>) =>
  Object.entries(values).map(([timestamp, entry]) => typeof entry === "string" ? { timestamp, resource_fees: entry, complete: true } : { timestamp, resource_fees: entry.value, complete: entry.complete });
const change = (values: Parameters<typeof days>[0], anchor = "2026-11-05") =>
  directory.directoryDayChange(directory.metricDirectoryPreview(scalar, days(values), anchor, "category"));

test("the change compares the latest completed day with the UTC day before it", () => {
  assert.equal(typeof directory.directoryDayChange, "function");
  assert.equal(change({ "2026-11-04": "150", "2026-11-03": "100" }), 50);
  assert.equal(change({ "2026-11-04": "75", "2026-11-03": "100" }), -25);
  assert.equal(change({ "2026-11-04": "100", "2026-11-03": "100" }), 0);
  assert.equal(change({ "2026-11-04": "0", "2026-11-03": "100" }), -100);
});

test("a missing day before leaves no change, however close the next known day is", () => {
  // 4 Nov against 2 Nov would read +50%, but that is two days, not the day before.
  assert.equal(change({ "2026-11-04": "150", "2026-11-02": "100" }), null);
  assert.equal(change({ "2026-11-04": "150", "2026-11-03": "", "2026-11-02": "100" }), null);
  assert.equal(change({ "2026-11-04": "150" }), null);
});

test("an open or incomplete day is never one side of the change", () => {
  // 5 Nov is the open day and 4 Nov is not complete: the latest completed day is 3 Nov, compared with 2 Nov.
  assert.equal(change({ "2026-11-05": { value: "9999", complete: false }, "2026-11-04": { value: "500", complete: false }, "2026-11-03": "125", "2026-11-02": "100" }), 25);
  // An incomplete day before is as good as missing.
  assert.equal(change({ "2026-11-04": "150", "2026-11-03": { value: "100", complete: false }, "2026-11-02": "100" }), null);
});

test("when the newest days are not indexed the change still belongs to the day shown", () => {
  const preview = directory.metricDirectoryPreview(scalar, days({ "2026-10-30": "300", "2026-10-29": "200" }), "2026-11-05", "category");
  assert.equal(preview.latest?.date, "2026-10-30");
  assert.equal(directory.directoryDayChange(preview), 50);
});

test("a change needs a positive value to measure from, and a preview with a latest day", () => {
  assert.equal(change({ "2026-11-04": "150", "2026-11-03": "0" }), null);
  assert.equal(change({ "2026-11-04": "-5", "2026-11-03": "-10" }), null);
  assert.equal(change({}), null);
  assert.equal(directory.directoryDayChange(undefined), null);
  assert.equal(directory.directoryDayChange(null), null);
  // The oldest day of the window has no day before it in the preview.
  assert.equal(change({ "2026-10-06": "150", "2026-10-05": "100" }), null);
});

test("a breakdown's change follows its one series, and needs that series on the day before", () => {
  const usdc = (issuer: string, value: string) => ({ base_asset: `USDC:${issuer}`, counter_asset: "native", value });
  const both = directory.metricDirectoryPreview(pair, [
    { timestamp: "2026-11-04", complete: true, breakdown: [usdc("issuer-a", "6.6"), usdc("issuer-b", "1000")] },
    { timestamp: "2026-11-03", complete: true, breakdown: [usdc("issuer-b", "900"), usdc("issuer-a", "6")] },
  ], "2026-11-05", "metric");
  assert.ok(Math.abs(directory.directoryDayChange(both)! - 10) < 1e-9);
  const otherSeriesOnly = directory.metricDirectoryPreview(pair, [
    { timestamp: "2026-11-04", complete: true, breakdown: [usdc("issuer-a", "6.6")] },
    { timestamp: "2026-11-03", complete: true, breakdown: [usdc("issuer-b", "900")] },
  ], "2026-11-05", "metric");
  assert.equal(directory.directoryDayChange(otherSeriesOnly), null);
});
