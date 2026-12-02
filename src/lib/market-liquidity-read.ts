import { z } from "zod";
import { assetCode } from "./explorer-discovery";
import { isLedgerSequence } from "./ledger-sequence";
import { isClassicMarket, type MarketIdentity } from "./market-identity";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime, sameRecordedChainTime } from "./recorded-chain-time";
import { marketAssetType, marketDecimal, marketInteger, marketRatio, matchesRoundedMarketRatio, tradeAssetIdentity } from "./trade-evidence";
import { compareUnsignedDecimals, sumUnsignedDecimals } from "./unsigned-decimal";

export const MARKET_LIQUIDITY_PATH = "/markets/liquidity";
const HOURS = 24, HOUR = 3600000;
const invalid = () => Error("Orion returned an invalid hourly market liquidity observation.");

export function marketLiquidityPath(pair: MarketIdentity): string {
  if (pair.base === pair.counter || !isClassicMarket(pair)) throw invalid();
  return MARKET_LIQUIDITY_PATH + "?" + new URLSearchParams({ base: pair.base, counter: pair.counter, hours: String(HOURS) });
}

export function marketLiquidityRequest(url: URL): MarketIdentity | null {
  const args = url.searchParams;
  const base = args.get("base"), counter = args.get("counter");
  if (url.pathname !== MARKET_LIQUIDITY_PATH || url.hash || url.username || url.password || args.size !== 3 || args.get("hours") !== String(HOURS) ||
      !base || !counter || base === counter || !isClassicMarket({ base, counter })) return null;
  return { base, counter };
}

const asset = z.object({ asset_type: marketAssetType, asset_code: z.string(), asset_issuer: z.string(), canonical_id: z.string() });
const observedAt = recordedChainTime.max(40);
const ledger = marketInteger.refine(value => isLedgerSequence(Number(value))).transform(Number);
const amount = marketDecimal.nullable();
const row = z.object({
  hour_start: observedAt, hour_end: observedAt, captured_at: observedAt.nullish(), captured_ledger: ledger.nullish(),
  status: z.enum(["measured", "unavailable", "unusable"]), reason: z.string().max(120).nullable(), complete: z.boolean(),
  best_bid: amount, best_ask: amount, midpoint: amount, spread_abs: amount,
  best_bid_r: marketRatio.nullish(), best_ask_r: marketRatio.nullish(), midpoint_r: marketRatio.nullish(),
  spread_bps: z.number().min(0).max(20000).nullable(),
  bid_depth_2pct_quote: amount, ask_depth_2pct_quote: amount, total_depth_2pct_quote: amount,
  bid_levels_in_2pct: z.number().int().min(0).max(200), ask_levels_in_2pct: z.number().int().min(0).max(200),
});
const payload = z.object({
  definition_version: z.literal("market-liquidity-24h-v1"), network: z.enum(["pubnet", "public"]),
  base_asset: asset, quote_asset: asset, pair: z.string().max(201), quote_unit: z.string().max(12),
  price_orientation: z.literal("quote_per_base"), depth_unit: z.literal("quote_notional"),
  capture_rule: z.literal("hourly_utc_orderbook_snapshot_top_200_levels"), has_more: z.literal(false),
  _embedded: z.object({ records: z.array(row).length(HOURS) }),
  _links: z.object({ self: z.object({ href: z.string().max(4096) }) }),
  snapshot: z.object({ id: z.string().min(1).max(128), closed_at: observedAt, through_ledger: ledger }),
  coverage: z.object({ complete: z.boolean(), measured_hours: z.number().int(), missing_hours: z.number().int(),
    unusable_hours: z.number().int(), source: z.literal("hourly_orderbook_snapshots") }),
});

type WireRow = z.infer<typeof row>;
export type MarketLiquidityHour = {
  start: string;
  state: "measured" | "missing" | "unusable" | "not reported";
  capture?: string;
  ledger?: number;
  complete?: boolean;
  bid?: string;
  ask?: string;
  midpoint?: string;
  spreadBps?: string;
  bidDepth?: string;
  askDepth?: string;
};

type Ratio = { n: string; d: string };
function admittedPrice(price: string | null, ratio: Ratio | null | undefined): boolean {
  return price === null ? !ratio : !!ratio && matchesRoundedMarketRatio(price, ratio);
}

function measured(hour: WireRow): boolean {
  const { best_bid_r: bid, best_ask_r: ask, midpoint_r: mid, midpoint, spread_abs: spread, spread_bps: bps } = hour;
  const { bid_depth_2pct_quote: bidDepth, ask_depth_2pct_quote: askDepth, total_depth_2pct_quote: totalDepth } = hour;
  if (!bid || !ask || !mid || midpoint === null || spread === null || bps === null || bidDepth === null || askDepth === null || totalDepth === null) return false;
  const bidTerm = BigInt(bid.n) * BigInt(ask.d), askTerm = BigInt(ask.n) * BigInt(bid.d);
  if (bidTerm > askTerm) return false;
  const delta = askTerm - bidTerm, sum = askTerm + bidTerm, denominator = BigInt(bid.d) * BigInt(ask.d);
  return BigInt(mid.n) * denominator * BigInt(2) === BigInt(mid.d) * sum &&
    matchesRoundedMarketRatio(spread, { n: delta, d: denominator }) &&
    matchesRoundedMarketRatio(String(bps), { n: delta * BigInt(20000), d: sum }, 4) &&
    (hour.bid_levels_in_2pct > 0 || compareUnsignedDecimals(bidDepth, "0") === 0) &&
    (hour.ask_levels_in_2pct > 0 || compareUnsignedDecimals(askDepth, "0") === 0) &&
    compareUnsignedDecimals(sumUnsignedDecimals([bidDepth, askDepth])!, totalDepth) === 0 && hour.reason === null;
}

function reviewedHour(hour: WireRow, start: number, throughLedger: number): MarketLiquidityHour {
  const isoStart = new Date(start).toISOString(), finish = new Date(start + HOUR).toISOString();
  if (!sameRecordedChainTime(hour.hour_start, isoStart) || !sameRecordedChainTime(hour.hour_end, finish) ||
      !admittedPrice(hour.best_bid, hour.best_bid_r) || !admittedPrice(hour.best_ask, hour.best_ask_r) ||
      !admittedPrice(hour.midpoint, hour.midpoint_r)) throw invalid();
  const hasCapture = !!hour.captured_at && hour.captured_ledger != null;
  const anyCapture = hour.captured_at != null || hour.captured_ledger != null;
  if (anyCapture && (!hasCapture || Date.parse(hour.captured_at!) < start || Date.parse(hour.captured_at!) >= start + HOUR || hour.captured_ledger! > throughLedger)) throw invalid();
  const projection = {
    start: isoStart, capture: hour.captured_at ?? undefined, ledger: hour.captured_ledger ?? undefined,
    bid: hour.best_bid ?? undefined, ask: hour.best_ask ?? undefined,
  };
  if (hour.status === "measured") {
    if (!hasCapture || !measured(hour)) throw invalid();
    return { ...projection, state: "measured", complete: hour.complete, midpoint: hour.midpoint!, spreadBps: String(hour.spread_bps),
      bidDepth: hour.bid_depth_2pct_quote!, askDepth: hour.ask_depth_2pct_quote! };
  }
  if (hour.complete || !hour.reason || hour.midpoint !== null || hour.spread_abs !== null || hour.spread_bps !== null ||
      hour.bid_depth_2pct_quote !== null || hour.ask_depth_2pct_quote !== null || hour.total_depth_2pct_quote !== null ||
      hour.bid_levels_in_2pct !== 0 || hour.ask_levels_in_2pct !== 0) throw invalid();
  if (hour.reason === "observation_missing") {
    if (hour.status !== "unavailable" || anyCapture || hour.best_bid !== null || hour.best_ask !== null) throw invalid();
    return { start: isoStart, state: "missing" };
  }
  if (!hasCapture) throw invalid();
  return { ...projection, state: "unusable" };
}

function resolvedAsset(value: z.infer<typeof asset>): string | null {
  if (value.asset_type === "native") return value.asset_code === "XLM" && value.asset_issuer === "" ? "native" : null;
  return tradeAssetIdentity(value.asset_type, value.asset_code, value.asset_issuer);
}

export function parseMarketLiquidity(value: unknown, pair: MarketIdentity, startedAt: number) {
  const parsed = payload.safeParse(value);
  if (!parsed.success) throw invalid();
  const page = parsed.data;
  if (page.pair !== `${pair.base}/${pair.counter}` || page.base_asset.canonical_id !== pair.base || resolvedAsset(page.base_asset) !== pair.base ||
      page.quote_asset.canonical_id !== pair.counter || resolvedAsset(page.quote_asset) !== pair.counter || page.quote_unit !== assetCode(pair.counter)) throw invalid();
  const self = new URL(page._links.self.href, ORION_ORIGIN);
  const linked = marketLiquidityRequest(self);
  if ((self.origin !== ORION_ORIGIN && self.origin !== "https://orion.stellarchain.io") || linked?.base !== pair.base || linked.counter !== pair.counter) throw invalid();
  if (!Number.isSafeInteger(startedAt) || startedAt <= 0) throw invalid();
  const completed = Math.floor(startedAt / HOUR) * HOUR;
  const edge = Date.parse(page.snapshot.closed_at);
  if ((edge !== completed && edge !== completed + HOUR) || !sameRecordedChainTime(page.snapshot.closed_at, new Date(edge).toISOString())) throw invalid();
  const first = edge - HOURS * HOUR;
  const hours = page._embedded.records.map((hour, index) => reviewedHour(hour, first + index * HOUR, page.snapshot.through_ledger));
  let previous = 0;
  for (const hour of hours) {
    if (hour.ledger === undefined) continue;
    if (hour.ledger <= previous) throw invalid();
    previous = hour.ledger;
  }
  const coverage = page.coverage;
  if (coverage.measured_hours !== hours.filter(hour => hour.state === "measured").length ||
      coverage.missing_hours !== hours.filter(hour => hour.state === "missing").length ||
      coverage.unusable_hours !== hours.filter(hour => hour.state === "unusable").length ||
      (coverage.complete && !page._embedded.records.every(hour => hour.complete))) throw invalid();
  if (edge > completed) {
    // Orion includes the current UTC hour before it closes. Align the display to
    // completed hours and keep the leftmost uncovered slot distinct from a reported gap.
    hours.pop();
    hours.unshift({ start: new Date(completed - HOURS * HOUR).toISOString(), state: "not reported" });
  }
  return { hours, through: new Date(completed).toISOString(), quote: page.quote_unit };
}
