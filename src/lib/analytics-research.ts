import { CATEGORIES, metricTitle, type Metric } from "./explorer-discovery";
import { isChartableMetric } from "./analytics-series";
import type { AggregateId, TransactionTypesTaxonomy } from "./analytics-aggregates";

export const ANALYTICS_PRICE_VIEW = "/analytics?section=prices";
export interface ResearchMetric extends Metric { title: string; preview: "hours" | "fees" | "size" | "types"; sourceId?: AggregateId; taxonomy?: TransactionTypesTaxonomy }
export const RESEARCH_METRICS: ResearchMetric[] = [
  { id: "network/activity-hours", category: "network", metric: "activity-hours", key: "activity_hours", unit: "operations", dimensions: ["weekday", "hour"], title: "Hourly activity", preview: "hours" },
  { id: "fees/distribution", category: "fees", metric: "distribution", key: "distribution", unit: "transactions", dimensions: ["fee_range"], title: "Fee distribution", preview: "fees" },
  { id: "ledgers/history-size", category: "ledgers", metric: "history-size", key: "history_size", unit: "bytes", dimensions: [], title: "Blockchain size", preview: "size" },
  { id: "transactions/types", category: "transactions", metric: "types", key: "types", unit: "transactions", dimensions: ["type"], title: "Transaction families", preview: "types", taxonomy: "operation-family-v1" },
  { id: "transactions/operation-types", category: "transactions", metric: "operation-types", key: "operation_types", unit: "transactions", dimensions: ["type"], title: "Transaction operation types", preview: "types", sourceId: "transactions/types", taxonomy: "single-operation-type-v1" },
];
/** Preserve the existing taxonomy URL while giving each chart its own identity. */
export const analyticsMetricId = (id: string, taxonomy?: string | null) => id === "transactions/types" && taxonomy === "single-operation-type-v1" ? "transactions/operation-types" : id;

const sectionDefaults: Record<string, string> = {
  activity: "payments/direct",
  performance: "fees/p50",
  assets: "markets/trades",
  applications: "contracts/events",
};

export function resolveAnalyticsMetric(section: string | null, metric: string | null, taxonomy?: string | null): string {
  const fallback = section !== null && Object.hasOwn(sectionDefaults, section)
    ? sectionDefaults[section]
    : sectionDefaults.activity;
  return analyticsMetricId(metric !== null && /^[a-z]+\/[a-z0-9-]+$/.test(metric) ? metric : fallback, taxonomy);
}

export const ANALYTICS_CATEGORIES: Record<string, string> = Object.assign(
  Object.create(null), CATEGORIES, { transactions: "Transactions" },
);
// The API identity remains network/activity-hours; navigation shares Network.
export const analyticsNavigationCategory = (category: string) => category === "network" ? "ledgers" : category;
export const researchMetric = (id: string) => RESEARCH_METRICS.find(metric => metric.id === id);
export function isAnalyticsMetricRoute(category: string, metric: string): boolean {
  return /^[-a-z0-9]+$/.test(metric) &&
    (Object.hasOwn(CATEGORIES, category) || researchMetric(`${category}/${metric}`) !== undefined);
}
export const analyticsMetricTitle = (metric: Metric) => researchMetric(metric.id)?.title ?? metricTitle(metric);
export function analyticsMetrics(catalog: Metric[]) {
  return [...catalog.filter(metric => !researchMetric(metric.id) && isChartableMetric(metric)), ...RESEARCH_METRICS];
}
