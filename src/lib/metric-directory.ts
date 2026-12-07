import type { Metric } from "./explorer-discovery";
import type { Statistic } from "./stellar-model";
import { dayOffset, validDay } from "./utc-day";

export function directoryScalarFields(metrics: Metric[]) {
  return [...new Set(metrics.filter(metric => !metric.dimensions.length && /^[a-z][a-z0-9_]*$/.test(metric.key)).map(metric => metric.key))].sort().join(",");
}
const numeric = (value: unknown) => {
  if ((typeof value !== "string" && typeof value !== "number") || (typeof value === "string" && !value.trim())) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
};
function identity(entry: Record<string, unknown>, dimensions: string[]) {
  const fields = dimensions.map(key => [key, entry[key]] as const);
  if (fields.some(([, value]) => typeof value !== "string" || !value)) return null;
  return JSON.stringify(fields);
}
function shortIdentity(value: string, asset: boolean) {
  if (asset && value === "native") return "XLM";
  const [code, issuer] = value.split(":");
  if (asset && issuer) return `${code} · ${issuer.length > 12 ? issuer.slice(0, 4) + "…" + issuer.slice(-4) : issuer}`;
  return value.length > 24 ? value.slice(0, 8) + "…" + value.slice(-6) : value.replaceAll("_", " ");
}
export interface DirectoryPoint { date: string; value: number | null; exact: string | null }
export interface DirectoryPreview {
  points: DirectoryPoint[];
  latest: DirectoryPoint | null;
  series: { identity: string; label: string; description: string } | null;
}

/** A bounded closed-day preview. Different assets/pairs never become one total. */
export function metricDirectoryPreview(metric: Metric, rows: Statistic[], anchor: string, shape: "category" | "metric"): DirectoryPreview {
  const from = dayOffset(anchor, -30);
  const eligible = rows.filter(row => typeof row.timestamp === "string" && validDay(row.timestamp.slice(0, 10)) && row.timestamp.slice(0, 10) >= from && row.timestamp.slice(0, 10) < anchor && row.complete !== false)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const entries = (row: Statistic) => Array.isArray(row.breakdown) ? row.breakdown.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object") : [];
  let series: DirectoryPreview["series"] = null;
  if (metric.dimensions.length) {
    for (const row of eligible) {
      const entry = entries(row).find(entry => identity(entry, metric.dimensions) !== null && numeric(entry.value) !== null);
      if (entry) {
        series = {
          identity: identity(entry, metric.dimensions)!,
          label: metric.dimensions.filter(key => !(key === "market_id" && entry.venue === "sdex" && metric.dimensions.includes("base_asset") && metric.dimensions.includes("counter_asset")))
            .map(key => shortIdentity(String(entry[key]), key === "asset" || key.endsWith("_asset"))).join(" / "),
          description: metric.dimensions.map(key => `${key.replaceAll("_", " ")}: ${String(entry[key])}`).join(" · "),
        };
        break;
      }
    }
  }
  const byDay = new Map(eligible.map(row => [row.timestamp.slice(0, 10), row]));
  const points = Array.from({ length: 30 }, (_, index) => {
    const date = dayOffset(from, index), row = byDay.get(date);
    const raw = !row ? null : metric.dimensions.length
      ? entries(row).find(entry => identity(entry, metric.dimensions) === series?.identity)?.value
      : row[shape === "category" ? metric.key : "value"];
    const value = numeric(raw);
    return { date, value, exact: value === null ? null : String(raw) };
  });
  return { points, latest: points.findLast(point => point.value !== null) ?? null, series };
}

/**
 * The latest day's change on the UTC day before it, in percent. Both are
 * completed days of the preview, matched by date: when the day before has no
 * value there is no change to state, however close the next known day is. A
 * percentage also needs a positive value to measure from.
 */
export function directoryDayChange(preview: Pick<DirectoryPreview, "points" | "latest"> | null | undefined): number | null {
  const latest = preview?.latest;
  if (!preview || !latest || latest.value === null) return null;
  const dayBefore = dayOffset(latest.date, -1);
  const prior = preview.points.find(point => point.date === dayBefore)?.value ?? null;
  if (prior === null || !(prior > 0)) return null;
  const change = (latest.value / prior - 1) * 100;
  return Number.isFinite(change) ? change : null;
}
