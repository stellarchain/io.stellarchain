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
