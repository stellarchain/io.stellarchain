import type { Metric } from "./explorer-discovery";
import {
  metricAggregation,
  type AnalyticsRange,
  type Observation,
} from "./analytics-model";
import { validDay } from "./utc-day";

interface DimensionChart {
  dimensions: string[];
  label: string;
}
export const DIMENSIONAL_METRICS: Record<string, DimensionChart> = {
  "contracts/functions": {
    dimensions: ["contract_id", "function_name"],
    label: "Contract function",
  },
  "contracts/storage-mutations": {
    dimensions: ["durability", "change_type"],
    label: "Storage change",
  },
  "ledgers/failure-codes": { dimensions: ["code"], label: "Failure code" },
};
export const ASSET_SCOPED_METRICS = new Set([
  "assets/transferred-value",
  "assets/corridors",
  "assets/stablecoin-transfers",
  "assets/stablecoin-volume",
  "markets/base-volume",
  "markets/quote-volume",
  "markets/vwap",
  "markets/liquidity",
]);
export const removedMetricReason = (id: string) =>
  ASSET_SCOPED_METRICS.has(id)
    ? "Individual asset and market activity belongs on asset pages. Network analytics focuses on network-wide metrics."
    : null;
export function isChartableMetric(metric: Metric) {
  if (removedMetricReason(metric.id)) return false;
  if (!metric.dimensions.length) return true;
  const config = DIMENSIONAL_METRICS[metric.id];
  return (
    !!config &&
    metric.dimensions.length === config.dimensions.length &&
    config.dimensions.every((key) => metric.dimensions.includes(key))
  );
}
export interface AnalyticsSeriesOption {
  id: string;
  label: string;
  description: string;
  dimensions: Record<string, string>;
  coveredDays: number;
}
const short = (value: string) =>
  value.length > 16 ? `${value.slice(0, 6)}…${value.slice(-6)}` : value;
const readable = (value: string) => value.replaceAll("_", " ");
function display(dimensions: Record<string, string>) {
  if (dimensions.function_name)
    return `${dimensions.function_name} · ${short(dimensions.contract_id)}`;
  return Object.values(dimensions).map(readable).join(" · ");
}
function dimensionsOf(entry: Record<string, unknown>, keys: string[]) {
  const dimensions: Record<string, string> = {};
  for (const key of keys) {
    const value = entry[key];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > 160 ||
      /[\r\n]/.test(value)
    )
      return null;
    dimensions[key] = value;
  }
  return dimensions;
}
const identity = (dimensions: Record<string, string>, keys: string[]) =>
  JSON.stringify(keys.map((key) => [key, dimensions[key]]));
function numeric(value: unknown, unit: string) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value))
  )
    return null;
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0) return null;
  if (
    ["calls", "transactions", "payments", "mutations"].includes(unit) &&
    !Number.isSafeInteger(result)
  )
    return null;
  return String(value);
}
function entries(row: Observation) {
  return (Array.isArray(row.breakdown) ? row.breakdown : []).filter(
    (entry): entry is Record<string, unknown> =>
      !!entry && typeof entry === "object" && !Array.isArray(entry),
  );
}
function option(
  dimensions: Record<string, string>,
  keys: string[],
): AnalyticsSeriesOption {
  return {
    id: identity(dimensions, keys),
    dimensions,
    label: display(dimensions),
    description: keys
      .map((key) => `${readable(key)}: ${dimensions[key]}`)
      .join(" · "),
    coveredDays: 0,
  };
}

/** Select a network activity breakdown; an absent observation is unknown, never zero. */
export function analyticsSeriesModel(
  metric: Metric,
  source: Observation[],
  range: Pick<AnalyticsRange, "from" | "to" | "days">,
  requested: string | null,
) {
  const config = DIMENSIONAL_METRICS[metric.id];
  const keys = config?.dimensions ?? metric.dimensions;
  const optionsById = new Map<string, AnalyticsSeriesOption>();
  const daysById = new Map<string, Set<string>>();
  const rows = source.filter(
    (row) =>
      typeof row.timestamp === "string" && validDay(row.timestamp.slice(0, 10)),
  );
  const current = rows
    .filter(
      (row) =>
        row.timestamp.slice(0, 10) >= range.from &&
        row.timestamp.slice(0, 10) <= range.to &&
        row.complete !== false,
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  for (const row of current) {
    const seen = new Map<
      string,
      { item: AnalyticsSeriesOption; count: number }
    >();
    for (const entry of entries(row)) {
      const dimensions = dimensionsOf(entry, keys);
      if (!dimensions || numeric(entry.value, metric.unit) === null) continue;
      const item = option(dimensions, keys);
      const old = seen.get(item.id);
      seen.set(item.id, { item, count: (old?.count ?? 0) + 1 });
    }
    for (const { item, count } of seen.values()) {
      if (count !== 1) continue;
      if (!optionsById.has(item.id)) optionsById.set(item.id, item);
      const days = daysById.get(item.id) ?? new Set<string>();
      days.add(row.timestamp.slice(0, 10));
      daysById.set(item.id, days);
    }
  }
  const options = [...optionsById.values()]
    .map((item) => ({ ...item, coveredDays: daysById.get(item.id)?.size ?? 0 }))
    .sort((a, b) => b.coveredDays - a.coveredDays);
  let selected: AnalyticsSeriesOption | null =
    requested === null
      ? (options[0] ?? null)
      : (options.find((item) => item.id === requested) ?? null);
  let invalidSelection = false;
  if (requested !== null && !selected) {
    try {
      if (requested.length > 1500) throw new Error("Invalid identity");
      const pairs: unknown = JSON.parse(requested);
      if (
        !Array.isArray(pairs) ||
        pairs.length !== keys.length ||
        pairs.some(
          (pair, index) =>
            !Array.isArray(pair) ||
            pair.length !== 2 ||
            pair[0] !== keys[index],
        )
      )
        throw new Error("Invalid identity");
      const dimensions = dimensionsOf(Object.fromEntries(pairs), keys);
      if (!dimensions) throw new Error("Invalid identity");
      selected = option(dimensions, keys);
    } catch {
      invalidSelection = true;
    }
  }
  const projected: Observation[] = rows.map((row) => {
    const matches = selected
      ? entries(row).filter((entry) => {
          const dimensions = dimensionsOf(entry, keys);
          return dimensions && identity(dimensions, keys) === selected.id;
        })
      : [];
    const value =
      matches.length === 1 ? numeric(matches[0].value, metric.unit) : null;
    return {
      timestamp: row.timestamp,
      complete: row.complete,
      as_of: row.as_of,
      value,
    };
  });
  const coveredDays = new Set(
    projected
      .filter(
        (row) =>
          row.complete !== false &&
          row.value !== null &&
          row.timestamp.slice(0, 10) >= range.from &&
          row.timestamp.slice(0, 10) <= range.to,
      )
      .map((row) => row.timestamp.slice(0, 10)),
  ).size;
  const unit = metric.unit;
  const aggregation = metricAggregation(
    metric.category,
    metric.key,
    metric.unit,
  );
  const note = `Activity for the selected ${config?.label.toLowerCase() ?? "item"}.`;
  return {
    options,
    selected,
    rows: projected,
    unit,
    aggregation,
    coveredDays,
    invalidSelection,
    label: config?.label ?? "Item",
    note,
  };
}
