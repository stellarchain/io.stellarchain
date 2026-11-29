import { z } from "zod";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { marketDecimal, marketInteger } from "./trade-evidence";
import { UTC_DAY_MS } from "./utc-day";

export const aggregationObservation = z.object({
  timestamp: marketInteger.refine(value => Number.isSafeInteger(Number(value))),
  avg: marketDecimal,
});
export const aggregationSelf = z.object({ href: z.string().min(1).max(4096) });

const PAIR_FIELDS = ["base_asset_type", "base_asset_code", "base_asset_issuer", "counter_asset_type", "counter_asset_code", "counter_asset_issuer"];
const WINDOW_FIELDS = ["resolution", "start_time", "end_time", "order", "limit"];

/** A supplied self link identifies the response; next links describe another window. */
export function checkAggregationSelf(request: URL, self: string) {
  const observed = new URL(self, request);
  if (observed.origin !== ORION_ORIGIN || observed.pathname !== request.pathname) {
    throw Error("Orion returned observations for a different market source.");
  }
  if (!PAIR_FIELDS.every(field => {
    const values = observed.searchParams.getAll(field);
    return values.length <= 1 && (values[0] || null) === request.searchParams.get(field);
  })) throw Error("Orion returned observations for a different market pair.");
  if (WINDOW_FIELDS.some(field => {
    const values = observed.searchParams.getAll(field);
    return values.length > 1 || (values.length === 1 && values[0] !== request.searchParams.get(field));
  })) throw Error("Orion returned observations for a different trade aggregation window.");
}

/** UTC bucket sizes supported by Orion's trade aggregations. */
export const AGGREGATION_RESOLUTIONS: readonly number[] = [60_000, 300_000, 900_000, 3_600_000, UTC_DAY_MS, 7 * UTC_DAY_MS];
const bucket = aggregationObservation.extend({
  open: marketDecimal,
  high: marketDecimal,
  low: marketDecimal,
  close: marketDecimal,
  base_volume: marketDecimal,
  counter_volume: marketDecimal,
  trade_count: marketInteger,
});
export type TradeAggregation = z.infer<typeof bucket>;
const boundedAggregationPage = z.object({
  _embedded: z.object({ records: z.array(bucket).max(200) }),
  _links: z.object({ self: aggregationSelf.nullish() }).nullish(),
  coverage: z.object({
    complete: z.boolean().optional(),
    venues: z.array(z.string()).optional(),
    missing_buckets_semantics: z.string().optional(),
    resolution_ms: z.unknown().optional(),
    offset_ms: z.unknown().optional(),
    bucket_alignment: z.unknown().optional(),
    partial_latest_bucket: z.unknown().optional(),
  }).optional(),
});

export function parseBoundedAggregationPage(value: unknown, path: string) {
  const result = boundedAggregationPage.safeParse(value);
  const url = new URL(path, ORION_ORIGIN);
  const from = Number(url.searchParams.get("start_time")), to = Number(url.searchParams.get("end_time"));
  const resolution = Number(url.searchParams.get("resolution") ?? UTC_DAY_MS), limit = Number(url.searchParams.get("limit") ?? "200");
  if (!result.success || !Number.isInteger(limit) || limit < 1 || limit > 200 || result.data._embedded.records.length > limit)
    throw Error("Orion returned invalid price observations. Refresh to try again.");
  const { coverage, _links, _embedded } = result.data;
  if (_links?.self) checkAggregationSelf(url, _links.self.href);
  if (!AGGREGATION_RESOLUTIONS.includes(resolution) || ![from, to].every(value => Number.isSafeInteger(value) && value >= 0 && value % resolution === 0) || to <= from || to - from > 200 * resolution)
    throw Error("Invalid or unbounded history page.");
  const byTime = new Map<number, TradeAggregation>();
  for (const row of _embedded.records) {
    const time = Number(row.timestamp);
    if (time < from || time >= to || time % resolution || byTime.has(time)) throw Error("The history contains duplicate or out-of-window observations.");
    byTime.set(time, row);
  }
  return { from, to, resolution, byTime, coverage };
}
