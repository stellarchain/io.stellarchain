import { assetHistoryOrigin } from "./asset-history-origin";
import { assetKey, USDC, type DirectoryPricePoint } from "./explorer-discovery";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { parseIssuedAssetId } from "./stellar-model";
import { aggregationObservation, aggregationSelf, checkAggregationSelf } from "./trade-aggregation-evidence";

/** Horizon trade_aggregations resolutions (ms). */
export const DAY = 86400000;
export const WEEK = 7 * DAY;

export type PriceRange = "7" | "30" | "90" | "365" | "all";
export const PRICE_RANGES: { value: PriceRange; label: string }[] = [
  { value: "7", label: "7D" },
  { value: "30", label: "30D" },
  { value: "90", label: "90D" },
  { value: "365", label: "1Y" },
  { value: "all", label: "All" },
];
export const priceRange = (value: string | null): PriceRange =>
  PRICE_RANGES.some((r) => r.value === value) ? (value as PriceRange) : "30";

/** Query params naming one side (`base` or `counter`) of a trade pair. */
export function assetParams(side: "base" | "counter", asset: string) {
  const key = assetKey(asset);
  if (key === "native") return { [`${side}_asset_type`]: "native" };
  const issued = parseIssuedAssetId(key);
  if (!issued) throw new Error("Unsupported asset identifier.");
  const { code, issuer } = issued;
  return {
    [`${side}_asset_type`]: code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
    [`${side}_asset_code`]: code,
    [`${side}_asset_issuer`]: issuer,
  };
}

export function aggregationPath(
  base: string,
  counter: string,
  resolution: number,
  startTime: number,
) {
  const params = new URLSearchParams({
    ...assetParams("base", base),
    ...assetParams("counter", counter),
    resolution: String(resolution),
    start_time: String(Math.max(0, Math.floor(startTime / resolution) * resolution)),
    order: "asc",
    limit: "200",
  });
  return "/trade_aggregations?" + params;
}

export interface Aggregation {
  timestamp: string | number;
  avg?: string | null;
  base_volume?: string;
  trade_count?: string | number;
}
type Page = { _embedded: { records: Aggregation[] }; _links?: { next?: { href?: string }; self?: { href: string } | null }; coverage?: { complete?: boolean } };
export type Reader = (path: string) => Promise<Page>;
export type AggregationHistory = Aggregation[] & { complete?: boolean };
const sourceCoverage = (pages: { complete?: boolean }[]) => pages.every(page => page.complete === true) ? true : pages.some(page => page.complete === false) ? false : undefined;
const optionalAverageObservation = aggregationObservation.extend({ avg: aggregationObservation.shape.avg.nullish() });

/** Traverse the selected history; a request budget fails explicitly if exhausted. */
export async function readAggregations(
  read: Reader,
  base: string,
  counter: string,
  resolution: number,
  startTime: number,
  maxPages?: number,
): Promise<AggregationHistory> {
  if (!Number.isSafeInteger(resolution) || resolution <= 0 || !Number.isFinite(startTime) || (maxPages !== undefined && (!Number.isInteger(maxPages) || maxPages < 1))) throw Error("Invalid price history window.");
  const rows: Aggregation[] = [], coverage: { complete?: boolean }[] = [];
  let start = Math.max(0, Math.floor(startTime / resolution) * resolution), count = 0;
  const through = Math.floor(Date.now() / resolution) * resolution;
  while (start <= through) {
    if (maxPages !== undefined && count >= maxPages) throw Error("Price history is incomplete: the request budget was exhausted.");
    count++;
    const path = aggregationPath(base, counter, resolution, start);
    const page = await read(path);
    const records = page?._embedded?.records;
    if (!Array.isArray(records) || records.length > 200) throw Error("Invalid price history page.");
    const self = page._links?.self;
    if (self != null) {
      const link = aggregationSelf.safeParse(self);
      if (!link.success) throw Error("Invalid price history source link.");
      checkAggregationSelf(new URL(path, ORION_ORIGIN), link.data.href);
    }
    coverage.push(page.coverage ?? {});
    if (!records.length) break;
    let previous = start - resolution;
    for (const row of records) {
      const observation = optionalAverageObservation.safeParse(row);
      if (!observation.success) throw Error("Orion returned invalid price observations. Try again.");
      const at = Number(observation.data.timestamp);
      if (at < start || at > through || at % resolution !== 0 || at <= previous) throw Error("Price history contains inconsistent or non-advancing dates.");
      previous = at;
    }
    rows.push(...records);
    start = previous + resolution;
    if (records.length < 200 && !page._links?.next?.href) break;
  }
  return Object.assign(rows, { complete: sourceCoverage(coverage) });
}

const price = (row: Aggregation | undefined) => {
  const n = Number(row?.avg);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Continuous USDC price series: one point per bucket from the first trade
 * through `now`; buckets without any price are null (gaps). Each bucket uses
 * the direct USDC market when it traded, otherwise asset/XLM × XLM/USDC.
 * `routed` counts buckets priced via XLM.
 */
export function priceSeries(
  direct: Aggregation[],
  viaXlm: Aggregation[] | null,
  xlmUsdc: Aggregation[] | null,
  resolution: number,
  now: number,
): DirectoryPricePoint[] & { routed?: number } {
  const byTime = (rows: Aggregation[] | null) =>
    new Map((rows ?? []).map((r) => [Number(r.timestamp), r]));
  const d = byTime(direct),
    x = byTime(viaXlm),
    u = byTime(xlmUsdc);
  const routedPrice = (t: number) => {
    const a = price(x.get(t)),
      b = price(u.get(t));
    return a !== null && b !== null ? a * b : null;
  };
  const times = [...d.keys(), ...[...x.keys()].filter((t) => routedPrice(t) !== null)]
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const points: DirectoryPricePoint[] & { routed?: number } = [];
  points.routed = 0;
  if (!times.length) return points;
  const current = Math.floor(now / resolution) * resolution;
  for (let t = times[0]; t <= Math.max(current, times.at(-1)!); t += resolution) {
    let value = price(d.get(t));
    const viaXlm = value === null && (value = routedPrice(t)) !== null;
    if (viaXlm) points.routed++;
    points.push({
      date: new Date(t).toISOString().slice(0, 10),
      value,
      provisional: t + resolution > now,
      ...(viaXlm ? { viaXlm: true as const } : {}),
    });
  }
  return points;
}

/** Load the price history for a range; `all` uses weekly buckets from the start. */
export async function loadPriceHistory(
  asset: string,
  range: PriceRange,
  now: number,
  read: Reader,
): Promise<{ points: DirectoryPricePoint[]; resolution: number; routed: boolean; complete?: boolean }> {
  const resolution = range === "all" ? WEEK : DAY;
  let start = range === "all" ? 0 : now - (Number(range) - 1) * DAY;
  const key = assetKey(asset);
  if (key === USDC) return { points: [], resolution, routed: false };
  if (range === "all") start = Math.max(start, ...(await assetHistoryOrigin([key, USDC], now, read)).dates);
  const direct = readAggregations(read, key, USDC, resolution, start);
  if (key === "native") {
    const rows = await direct, points = priceSeries(rows, null, null, resolution, now);
    return { points, resolution, routed: false, complete: rows.complete };
  }
  // The XLM route fills buckets where the USDC market did not trade.
  const [d, viaXlm, xlmUsdc] = await Promise.all([
    direct,
    readAggregations(read, key, "native", resolution, start),
    readAggregations(read, "native", USDC, resolution, start),
  ]);
  const points = priceSeries(d, viaXlm, xlmUsdc, resolution, now);
  return { points, resolution, routed: (points.routed ?? 0) > 0, complete: sourceCoverage([d, viaXlm, xlmUsdc]) };
}

/** History for any DEX pair (base priced in counter); `all` is weekly from the start. */
export async function loadPairHistory(
  base: string,
  counter: string,
  range: PriceRange,
  now: number,
  read: Reader,
): Promise<{ points: DirectoryPricePoint[]; resolution: number; complete?: boolean }> {
  const resolution = range === "all" ? WEEK : DAY;
  let start = range === "all" ? 0 : now - (Number(range) - 1) * DAY;
  if (range === "all") start = Math.max(start, ...(await assetHistoryOrigin([assetKey(base), assetKey(counter)], now, read)).dates);
  const rows = await readAggregations(read, assetKey(base), assetKey(counter), resolution, start);
  return { points: [...priceSeries(rows, null, null, resolution, now)], resolution, complete: rows.complete };
}
