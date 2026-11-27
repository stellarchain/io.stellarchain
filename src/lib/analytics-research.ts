import { CATEGORIES, metricTitle, type Metric } from "./explorer-discovery";
import { isChartableMetric } from "./analytics-series";
import type { AggregateId, TransactionTypesTaxonomy } from "./analytics-aggregates";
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
export const ANALYTICS_CATEGORIES: Record<string, string> = { ...CATEGORIES, transactions: "Transactions" };
// The API identity remains network/activity-hours; navigation shares Network.
export const analyticsNavigationCategory = (category: string) => category === "network" ? "ledgers" : category;
export const researchMetric = (id: string) => RESEARCH_METRICS.find(metric => metric.id === id);
export const analyticsMetricTitle = (metric: Metric) => researchMetric(metric.id)?.title ?? metricTitle(metric);
export function analyticsMetrics(catalog: Metric[]) {
  return [...catalog.filter(metric => !researchMetric(metric.id) && isChartableMetric(metric)), ...RESEARCH_METRICS];
}
