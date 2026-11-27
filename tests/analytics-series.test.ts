import { test } from "node:test";
import assert from "node:assert/strict";
import * as series from "../src/lib/analytics-series";
import { analyticsMetrics } from "../src/lib/analytics-research";
import { compareObservations, parseRange } from "../src/lib/analytics-model";
import { metricDirectoryPreview } from "../src/lib/metric-directory";
import type { Metric } from "../src/lib/explorer-discovery";

const metric: Metric = {
  id: "contracts/functions",
  category: "contracts",
  metric: "functions",
  key: "functions",
  unit: "calls",
  dimensions: ["contract_id", "function_name"],
};
const range = parseRange(
  new URLSearchParams({
    range: "custom",
    from: "2026-11-04",
    to: "2026-11-05",
  }),
  "2026-11-06",
);
const a = { contract_id: "contract-a", function_name: "transfer", value: "10" };
const b = {
  contract_id: "contract-b",
  function_name: "transfer",
  value: "9999",
};
const rows = [
  { timestamp: "2026-11-05", complete: true, breakdown: [a, b] },
  {
    timestamp: "2026-11-04",
    complete: true,
    breakdown: [b, { ...a, value: "20" }],
  },
  {
    timestamp: "2026-11-03",
    complete: true,
    breakdown: [{ ...a, value: "5" }],
  },
  {
    timestamp: "2026-11-02",
    complete: true,
    breakdown: [{ ...a, value: "5" }],
  },
];
const scoped = [
  "assets/transferred-value",
  "assets/corridors",
  "assets/stablecoin-transfers",
  "assets/stablecoin-volume",
  "markets/base-volume",
  "markets/quote-volume",
  "markets/vwap",
  "markets/liquidity",
];

test("asset and market metrics stay out of network navigation even if catalog shape changes", () => {
  const hidden = scoped.map((id) => {
    const [category, key] = id.split("/");
    return {
      ...metric,
      id,
      category,
      metric: key,
      key: key.replaceAll("-", "_"),
      dimensions: [],
    };
  });
  for (const entry of hidden) {
    assert.equal(series.isChartableMetric(entry), false, entry.id);
    assert.ok(series.removedMetricReason(entry.id));
  }
  const result = analyticsMetrics([metric, ...hidden]);
  assert.equal(result.length, 6);
  assert.ok(!result.some((m) => scoped.includes(m.id)));
});

test("a function chart retains its contract identity across reordered daily lists", () => {
  const model = series.analyticsSeriesModel(metric, rows, range, null);
  assert.equal(model.selected?.dimensions.contract_id, "contract-a");
  assert.equal(model.unit, "calls");
  assert.deepEqual(
    model.rows.map((r) => r.value),
    ["10", "20", "5", "5"],
  );
  assert.equal(model.coveredDays, 2);
  assert.equal(model.options.length, 2);
  assert.notEqual(model.options[0].id, model.options[1].id);
  assert.equal(
    compareObservations(model.rows, range, model.aggregation).current,
    30,
  );
});

test("unreported, malformed, duplicated and incomplete observations never become known zeroes", () => {
  const model = series.analyticsSeriesModel(
    metric,
    [
      {
        timestamp: "2026-11-05",
        complete: true,
        breakdown: [{ ...a, value: "0" }],
      },
      { timestamp: "2026-11-04", complete: true, breakdown: [b] },
      { timestamp: "2026-11-03", complete: true, breakdown: [a, a] },
      {
        timestamp: "2026-11-02",
        complete: true,
        breakdown: [{ ...a, value: "" }],
      },
      { timestamp: "2026-11-01", complete: false, breakdown: [a] },
    ],
    range,
    JSON.stringify(metric.dimensions.map((k) => [k, a[k as keyof typeof a]])),
  );
  assert.deepEqual(
    model.rows.map((r) => r.value),
    ["0", null, null, null, "10"],
  );
  assert.equal(model.coveredDays, 1);
  assert.equal(compareObservations(model.rows, range, "sum").current, null);
});

test("shared identities persist without silently switching when a range has no matching series", () => {
  const id = JSON.stringify([
    ["contract_id", "missing-contract"],
    ["function_name", "transfer"],
  ]);
  const model = series.analyticsSeriesModel(metric, rows, range, id);
  assert.equal(model.selected?.id, id);
  assert.equal(model.coveredDays, 0);
  assert.ok(model.rows.every((r) => r.value === null));
  assert.equal(
    series.analyticsSeriesModel(metric, rows, range, "invalid").selected,
    null,
  );
  assert.equal(
    series.analyticsSeriesModel(metric, rows, range, "invalid")
      .invalidSelection,
    true,
  );
});

test("unknown dimensional metrics are hidden until an appropriate chart exists", () => {
  const unknown = { ...metric, id: "contracts/unknown", metric: "unknown" };
  assert.equal(series.isChartableMetric(unknown), false);
  const result = analyticsMetrics([unknown]);
  assert.equal(result.length, 5);
  assert.ok(!result.some(metric => metric.id === unknown.id));
});

test("every retained network breakdown produces a named independently chartable observation", () => {
  assert.deepEqual(Object.keys(series.DIMENSIONAL_METRICS).sort(), [
    "contracts/functions",
    "contracts/storage-mutations",
    "ledgers/failure-codes",
  ]);
  for (const [id, config] of Object.entries(series.DIMENSIONAL_METRICS)) {
    const [category, key] = id.split("/");
    const definition = {
      id,
      category,
      metric: key,
      key: key.replaceAll("-", "_"),
      dimensions: config.dimensions,
      unit: id.includes("failure")
        ? "transactions"
        : id.includes("storage")
          ? "mutations"
          : "calls",
    };
    const entry = Object.fromEntries(
      config.dimensions.map((d) => [
        d,
        d === "contract_id"
          ? "contract-a"
          : d === "function_name"
            ? "transfer"
            : "created",
      ]),
    );
    const model = series.analyticsSeriesModel(
      definition,
      [
        {
          timestamp: "2026-11-05",
          complete: true,
          breakdown: [{ ...entry, value: "123" }],
        },
      ],
      range,
      null,
    );
    assert.ok(model.selected?.label, id);
    assert.equal(model.rows[0].value, "123", id);
    assert.equal(model.aggregation, "sum");
  }
});

test("directory chart identities open the same breakdown in the full workspace", () => {
  const preview = metricDirectoryPreview(metric, rows, "2026-11-06", "metric");
  const model = series.analyticsSeriesModel(
    metric,
    rows,
    range,
    preview.series!.identity,
  );
  assert.equal(model.selected?.dimensions.contract_id, "contract-a");
  assert.equal(model.selected?.id, preview.series?.identity);
});

test("exact count strings are preserved and unsafe count numbers are rejected", () => {
  const exact = "9007199254740991";
  const model = series.analyticsSeriesModel(
    metric,
    [
      {
        timestamp: "2026-11-05",
        complete: true,
        breakdown: [{ ...a, value: exact }],
      },
    ],
    range,
    null,
  );
  assert.equal(model.rows[0].value, exact);
  for (const value of ["9007199254740993", "Infinity", "-1", "1.5"])
    assert.equal(
      series.analyticsSeriesModel(
        metric,
        [
          {
            timestamp: "2026-11-05",
            complete: true,
            breakdown: [{ ...a, value }],
          },
        ],
        range,
        null,
      ).selected,
      null,
    );
});
