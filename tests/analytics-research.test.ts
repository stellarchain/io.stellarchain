import { test } from "node:test";
import assert from "node:assert/strict";
import { RESEARCH_METRICS, analyticsMetricId, analyticsMetrics, researchMetric, analyticsMetricTitle } from "../src/lib/analytics-research";

test("each research chart has its own metric identity, title and preview", () => {
  assert.equal(RESEARCH_METRICS.length, 5);
  assert.deepEqual(new Set(RESEARCH_METRICS.map(metric => metric.preview)), new Set(["hours", "fees", "size", "types"]));
  for (const metric of RESEARCH_METRICS) {
    assert.equal(metric.id, metric.category + "/" + metric.metric);
    assert.equal(analyticsMetricTitle(metric), metric.title);
    assert.ok(researchMetric(metric.id));
  }
  assert.equal(researchMetric("payments/direct"), undefined);
});
test("specialized analytics charts remain assigned to their adapters without duplicate catalog entries", () => {
  const live = { id: "payments/direct", category: "payments", metric: "direct", key: "direct", unit: "payments", dimensions: [] };
  const catalog = [live, { ...live, id: "fees/distribution", category: "fees", metric: "distribution" }];
  const result = analyticsMetrics(catalog);
  assert.equal(result.length, 6);
  assert.equal(new Set(result.map(metric => metric.id)).size, 6);
  assert.equal(result.find(metric => metric.id === "fees/distribution"), researchMetric("fees/distribution"));
  assert.equal(analyticsMetricTitle(live), "Direct payments");
});

test("transaction families and exact operation types have distinct metric identities and sources", () => {
  const family = researchMetric("transactions/types"), exact = researchMetric("transactions/operation-types");
  assert.ok(family && exact, "Both transaction classifications need their own analytical section");
  assert.equal(family.title, "Transaction families"); assert.equal(exact.title, "Transaction operation types");
  assert.notEqual(family.id, exact.id);
  assert.equal(exact.sourceId, "transactions/types");
  assert.equal(family.taxonomy, "operation-family-v1"); assert.equal(exact.taxonomy, "single-operation-type-v1");
  assert.equal(analyticsMetricId("transactions/types"), family.id);
  assert.equal(analyticsMetricId("transactions/types", "single-operation-type-v1"), exact.id);
  assert.equal(analyticsMetricId("transactions/operation-types", "operation-family-v1"), exact.id);
  assert.equal(analyticsMetricId("payments/direct", "single-operation-type-v1"), "payments/direct");
});
