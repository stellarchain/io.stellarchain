import { z } from "zod";
import { STELLAR_HISTORY_START } from "./chain-history";
import { validDay } from "./utc-day";
import { assetParams, DAY } from "./asset-price-history";
import { assetMarketsPath, parseAssetMarkets, type AssetMarketPage } from "./asset-markets";
import { marketIdentity, type MarketIdentity } from "./market-identity";
import type { Collection } from "./explorer-discovery";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { marketAssetType, marketDecimal as decimal, marketInteger as integer, marketRatio as ratio, tradeAssetIdentity, tradeCoverage, tradeCursor, tradeCursorAdvances, tradeRecord, tradeSourceLink } from "./trade-evidence";
import { utcDateTime } from "@/lib/stellar-model";

const asset = z.object({ asset_type: marketAssetType, asset_code: z.string().optional(), asset_issuer: z.string().optional() });
const canonical = (value: z.infer<typeof asset>) => value.asset_type === "native" ? "native" : `${value.asset_code}:${value.asset_issuer}`;
export const marketVenue = (value: string) => value === "sdex" ? "Stellar DEX" : value;
export const marketUtc = (value: string) => utcDateTime(value);

export function marketObservationPath(identity: MarketIdentity): string {
  const checked = marketIdentity(identity.base, identity.counter);
  const url = new URL(assetMarketsPath(checked.base), ORION_ORIGIN);
  url.searchParams.set("base_asset", checked.base);
  url.searchParams.set("counter_asset", checked.counter);
  return url.pathname + url.search;
}
export function parseMarketObservation(value: unknown, identity: MarketIdentity): AssetMarketPage {
  const path = marketObservationPath(identity), page = parseAssetMarkets(value, identity.base, path);
  if (page._embedded.records.some(row => row.base_asset !== identity.base || row.counter_asset !== identity.counter)) throw Error("Orion returned a different market pair.");
  return page;
}

export function marketOrderBookPath(identity: MarketIdentity, limit = 12): string {
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error("Invalid order book limit");
  const params = new URLSearchParams({ limit: String(limit) });
  for (const [side, value] of [["base", identity.base], ["counter", identity.counter]] as const) {
    for (const [name, field] of Object.entries(assetParams(side, value))) params.set(name.replace(side, side === "base" ? "selling" : "buying"), field);
  }
  return "/order_book?" + params;
}
const level = z.object({ price: decimal, amount: decimal, price_r: ratio });
const book = z.object({ base: asset, counter: asset, bids: z.array(level).max(200), asks: z.array(level).max(200) });
export type MarketOrderBook = z.infer<typeof book>;
export function parseMarketOrderBook(value: unknown, identity: MarketIdentity): MarketOrderBook {
  const result = book.safeParse(value);
  if (!result.success) throw Error("Orion returned an invalid order book. Refresh to try again.");
  const parsed = result.data;
  if (canonical(parsed.base) !== identity.base || canonical(parsed.counter) !== identity.counter) throw Error("The order book belongs to a different pair.");
  return parsed;
}

/** Approximate quote notional within 2% of the best-bid/ask midpoint. */
export function marketDepth(book: MarketOrderBook, limit = 200): { bid: number; ask: number; bidComplete: boolean; askComplete: boolean; midpoint: number } | null {
  const price = (row: MarketOrderBook["bids"][number]) => Number(row.price_r.n) / Number(row.price_r.d);
  if (!book.bids.length || !book.asks.length) return null;
  const bid = price(book.bids[0]), ask = price(book.asks[0]);
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid) return null;
  for (const side of ["bids", "asks"] as const) {
    if (book[side].some((row, index, rows) => !Number.isFinite(price(row)) || price(row) <= 0 || (index > 0 && (side === "bids" ? price(row) > price(rows[index - 1]) : price(row) < price(rows[index - 1]))))) return null;
  }
  const midpoint = (bid + ask) / 2, lower = midpoint * 0.98, upper = midpoint * 1.02;
  const bids = book.bids.filter(row => price(row) >= lower), asks = book.asks.filter(row => price(row) <= upper);
  const bidDepth = bids.reduce((sum, row) => sum + Number(row.amount), 0), askDepth = asks.reduce((sum, row) => sum + Number(row.amount) * price(row), 0);
  if (!Number.isFinite(bidDepth) || !Number.isFinite(askDepth)) return null;
  return { bid: bidDepth, ask: askDepth, midpoint, bidComplete: book.bids.length < limit || price(book.bids.at(-1)!) < lower,
    askComplete: book.asks.length < limit || price(book.asks.at(-1)!) > upper };
}

export type MarketTradeVenue = "all" | "orderbook" | "liquidity_pool";
export function marketTradesPath(identity: MarketIdentity, options: { type?: MarketTradeVenue; order?: "asc" | "desc"; limit?: number } = {}): string {
  const limit = options.limit ?? 25;
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error("Invalid trade page size.");
  const type = options.type ?? "orderbook";
  return "/trades?" + new URLSearchParams({ ...assetParams("base", identity.base), ...assetParams("counter", identity.counter), ...(type === "all" ? {} : { trade_type: type }), limit: String(limit), order: options.order ?? "desc" });
}
export type MarketTrade = Omit<z.infer<typeof tradeRecord>, "pair">;
export type MarketTradePage = Collection<MarketTrade> & { coverage?: z.infer<typeof tradeCoverage> | null; has_more?: boolean };
const marketTradePage = z.object({
  _embedded: z.object({ records: z.array(tradeRecord).max(200) }),
  coverage: tradeCoverage.nullish(),
  _links: z.object({ next: z.object({ href: z.string().min(1).max(4096) }).optional() }).optional(),
  has_more: z.boolean().optional(),
});

const marketTradeParams = new Set([
  "base_asset_type", "base_asset_code", "base_asset_issuer",
  "counter_asset_type", "counter_asset_code", "counter_asset_issuer",
  "order", "limit", "trade_type", "cursor",
]);

export function marketTradeRequest(url: URL) {
  const params = url.searchParams;
  if (url.pathname !== "/trades" || [...params.keys()].some(key => !marketTradeParams.has(key) || params.getAll(key).length !== 1)) return null;
  const base = tradeAssetIdentity(params.get("base_asset_type"), params.get("base_asset_code"), params.get("base_asset_issuer"));
  const counter = tradeAssetIdentity(params.get("counter_asset_type"), params.get("counter_asset_code"), params.get("counter_asset_issuer"));
  const order = params.get("order"), venue = params.get("trade_type"), cursor = params.get("cursor");
  const pageSize = params.get("limit") ?? "", limit = Number(pageSize);
  if (!base || !counter || base === counter || (order !== "asc" && order !== "desc") ||
      (venue !== null && venue !== "orderbook" && venue !== "liquidity_pool") ||
      !/^\d{1,3}$/.test(pageSize) || limit < 1 || limit > 200 ||
      (cursor !== null && !tradeCursor.safeParse(cursor).success)) return null;
  return { pair: { base, counter }, order, venue, limit, cursor, params } as const;
}

export function parseMarketTradePage(value: unknown, request: NonNullable<ReturnType<typeof marketTradeRequest>>): MarketTradePage {
  const result = marketTradePage.safeParse(value);
  if (!result.success) throw Error("Orion returned invalid trade evidence. Refresh to try again.");
  const { pair: identity, order, venue, limit, params } = request;
  let previous = request.cursor;
  const parsed = result.data, source = parsed._embedded.records;
  if (source.length > limit || (!source.length && parsed.has_more === true)) {
    throw Error("Orion returned an invalid trade window. Refresh to try again.");
  }
  const records = source.map(({ pair, ...row }) => {
    if (pair.base !== identity.base || pair.counter !== identity.counter) throw Error("A trade belongs to a different market pair.");
    if (venue && row.trade_type !== venue) throw Error("A trade belongs to a different venue.");
    if (previous !== null && !tradeCursorAdvances(row.paging_token, previous, order)) throw Error("Orion returned a non-advancing trade cursor. Refresh to try again.");
    previous = row.paging_token;
    return row;
  });
  const href = parsed._links?.next?.href;
  if (href && records.length && parsed.has_more !== false) {
    const next = tradeSourceLink(href);
    if (!next || next.pathname !== "/trades" || next.searchParams.getAll("cursor").length !== 1 ||
        next.searchParams.get("cursor") !== previous ||
        [...next.searchParams].some(([key, field]) => key !== "cursor" && params.get(key) !== field)) {
      throw Error("Orion returned an invalid trade continuation. Refresh to try again.");
    }
  }
  return { ...parsed, _embedded: { records } };
}

export function parseMarketTrades(value: unknown, identity: MarketIdentity, path = marketTradesPath(identity, { type: "all" })): MarketTradePage {
  const request = marketTradeRequest(new URL(path, ORION_ORIGIN));
  if (!request) throw Error("Orion returned an invalid trade window. Refresh to try again.");
  if (request.pair.base !== identity.base || request.pair.counter !== identity.counter) throw Error("A trade belongs to a different market pair.");
  return parseMarketTradePage(value, request);
}

/** An explicitly rounded visual price; the exact ratio remains available. */
export function marketRatioPrice(price: { n: string; d: string }): string {
  const precision = Math.max(7, BigInt(price.d).toString().length - BigInt(price.n).toString().length + 6);
  const digits = (BigInt(price.n) * BigInt(10) ** BigInt(precision) / BigInt(price.d)).toString().padStart(precision + 1, "0");
  return digits.slice(0, -precision) + "." + digits.slice(-precision);
}

export type MarketHistoryRange = "7" | "30" | "90" | "365" | "all" | "custom";
export interface MarketCustomRange { from: string; through: string }
export const marketHistoryRange = (value: string | null): MarketHistoryRange =>
  ["7", "30", "90", "365", "all", "custom"].includes(value ?? "") ? value as MarketHistoryRange : "30";

/** Bucket sizes Orion's trade aggregations accept: 1m, 5m, 15m, 1h, 1d and 1w. */
export const MARKET_RESOLUTIONS = [60000, 300000, 900000, 3600000, DAY, 7 * DAY] as const;
/** The week reads 5-minute candles; longer and custom ranges read completed UTC days. */
export const marketHistoryResolution = (range: MarketHistoryRange) => range === "7" ? 300000 : DAY;

export function marketHistoryWindow(range: MarketHistoryRange, through: number, custom?: MarketCustomRange) {
  if (!Number.isFinite(through) || through <= 0) throw Error("A valid history observation time is required.");
  // Windows end at the last completed bucket: a UTC day, or a 5-minute bucket for the week.
  const resolution = marketHistoryResolution(range);
  const to = Math.floor(through / resolution) * resolution, earliest = Date.parse(STELLAR_HISTORY_START + "T00:00:00Z");
  if (range === "custom") {
    if (!custom || !validDay(custom.from) || !validDay(custom.through)) throw Error("Choose valid UTC dates.");
    const from = Date.parse(custom.from + "T00:00:00Z"), end = Date.parse(custom.through + "T00:00:00Z") + DAY;
    if (from < earliest) throw Error(`History starts on ${STELLAR_HISTORY_START}.`);
    if (end > to) throw Error("Choose completed UTC days, through yesterday.");
    if (end <= from) throw Error("The end date must be on or after the start date.");
    return { from, to: end };
  }
  const from = range === "all" ? earliest : Math.max(earliest, to - Number(range) * DAY);
  if (!Number.isSafeInteger(from) || from >= to) throw Error("No completed UTC history window is available.");
  return { from, to };
}
export function marketHistoryWindowPath(identity: MarketIdentity, from: number, to: number, resolution: number = DAY,
  { order = "asc", limit = 200 }: { order?: "asc" | "desc"; limit?: number } = {},
): string {
  if (!(MARKET_RESOLUTIONS as readonly number[]).includes(resolution) || ![from, to].every(value => Number.isSafeInteger(value) && value >= 0 && value % resolution === 0) || from >= to) throw Error("Invalid UTC history window.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw Error("Invalid market history page size.");
  const checked = marketIdentity(identity.base, identity.counter);
  return "/trade_aggregations?" + new URLSearchParams({ ...assetParams("base", checked.base), ...assetParams("counter", checked.counter), resolution: String(resolution), start_time: String(from), end_time: String(to), order, limit: String(limit) });
}
/** One upstream page; use loadMarketHistory to traverse a complete date window. */
export function marketHistoryPath(identity: MarketIdentity, range: MarketHistoryRange, through: number, custom?: MarketCustomRange): string {
  const window = marketHistoryWindow(range, through, custom);
  return marketHistoryWindowPath(identity, window.from, Math.min(window.to, window.from + 200 * marketHistoryResolution(range)), marketHistoryResolution(range));
}
const bucket = z.object({ timestamp: integer.refine(value => Number.isSafeInteger(Number(value))), avg: decimal, open: decimal, high: decimal, low: decimal, close: decimal, base_volume: decimal, counter_volume: decimal, trade_count: integer });
export interface MarketHistory {
  from: number;
  to: number;
  /** Bucket size in milliseconds; every point and record sits on this UTC grid. */
  resolution: number;
  originVerified?: boolean;
  records: z.infer<typeof bucket>[];
  points: { date: string; time: number; value: number | null }[];
  complete?: boolean;
  /** Windows Orion returned empty and incomplete, typically when its upstream was briefly unavailable. */
  unfilled?: number;
  venues: string[];
  missing?: string;
}
const historyPage = z.object({
  _embedded: z.object({ records: z.array(bucket).max(200) }),
  _links: z.object({ self: z.object({ href: z.string().min(1).max(4096) }).nullish() }).nullish(),
  coverage: z.object({ complete: z.boolean().optional(), venues: z.array(z.string()).optional(), missing_buckets_semantics: z.string().optional() }).optional(),
});
const PAIR_FIELDS = ["base_asset_type", "base_asset_code", "base_asset_issuer", "counter_asset_type", "counter_asset_code", "counter_asset_issuer"];
const HISTORY_WINDOW_FIELDS = ["resolution", "start_time", "end_time", "order", "limit"];

/** A supplied self link identifies the response; next links describe another window. */
function checkHistorySelf(request: URL, self: string) {
  const observed = new URL(self, request);
  if (observed.origin !== ORION_ORIGIN || observed.pathname !== request.pathname) {
    throw Error("Orion returned observations for a different market source.");
  }
  if (!PAIR_FIELDS.every(field => {
    const values = observed.searchParams.getAll(field);
    return values.length <= 1 && (values[0] || null) === request.searchParams.get(field);
  })) throw Error("Orion returned observations for a different market pair.");
  if (HISTORY_WINDOW_FIELDS.some(field => {
    const values = observed.searchParams.getAll(field);
    return values.length > 1 || (values.length === 1 && values[0] !== request.searchParams.get(field));
  })) throw Error("Orion returned observations for a different trade aggregation window.");
}

export function parseMarketHistory(value: unknown, path: string): MarketHistory {
  const result = historyPage.safeParse(value);
  const url = new URL(path, ORION_ORIGIN), start = Number(url.searchParams.get("start_time")), end = Number(url.searchParams.get("end_time"));
  const resolution = Number(url.searchParams.get("resolution") ?? DAY), limit = Number(url.searchParams.get("limit") ?? "200");
  if (!result.success || !Number.isInteger(limit) || limit < 1 || limit > 200 || result.data._embedded.records.length > limit)
    throw Error("Orion returned invalid price observations. Refresh to try again.");
  const parsed = result.data;
  if (parsed._links?.self) checkHistorySelf(url, parsed._links.self.href);
  if (!(MARKET_RESOLUTIONS as readonly number[]).includes(resolution) || ![start, end].every(value => Number.isSafeInteger(value) && value >= 0 && value % resolution === 0) || end <= start || end - start > 200 * resolution) throw Error("Invalid or unbounded history page.");
  const byTime = new Map<number, z.infer<typeof bucket>>();
  for (const row of parsed._embedded.records) {
    const time = Number(row.timestamp);
    if (time < start || time >= end || time % resolution || byTime.has(time)) throw Error("The history contains duplicate or out-of-window observations.");
    byTime.set(time, row);
  }
  const points = [];
  for (let time = start; time < end; time += resolution) {
    const row = byTime.get(time), value = row ? Number(row.avg) : null;
    points.push({ date: new Date(time).toISOString().slice(0, 10), time, value: value !== null && Number.isFinite(value) && value > 0 ? value : null });
  }
  return { from: start, to: end, resolution, records: [...byTime.values()].sort((a, b) => Number(a.timestamp) - Number(b.timestamp)), points, complete: parsed.coverage?.complete, venues: parsed.coverage?.venues ?? [], missing: parsed.coverage?.missing_buckets_semantics };
}

/** Compact visual notation; callers keep the exact decimal in their tooltip. */
export function marketDisplayDecimal(value: string | null, maxCharacters = 18): string {
  if (value === null || !/^\d+(?:\.\d+)?$/.test(value)) return "—";
  const [raw, fraction = ""] = value.split("."), whole = raw.replace(/^0+(?=\d)/, "");
  const significant = (whole === "0" ? fraction : whole + fraction).replace(/^0+/, "");
  if (!significant) return "0";
  const grouped = BigInt(whole).toLocaleString("en-GB");
  const formatted = grouped + (fraction ? "." + fraction : "");
  const trimmedFraction = fraction.replace(/0+$/, "");
  const shorter = grouped + (trimmedFraction ? "." + trimmedFraction : "");
  if (formatted.length > maxCharacters && shorter.length <= maxCharacters) return shorter;
  // Ordinary quantities stay in grouped decimal notation. Reduce fractional
  // display precision to fit the column; exact source strings remain inspectable.
  if (formatted.length > maxCharacters && whole.length <= 12 && grouped.length <= maxCharacters && (whole !== "0" || fraction.search(/[1-9]/) < 6)) {
    for (let places = Math.max(0, maxCharacters - grouped.length - 1); places >= 0; places--) {
      const rounded = (BigInt(whole + fraction.slice(0, places).padEnd(places, "0")) + ((fraction[places] ?? "0") >= "5" ? BigInt(1) : BigInt(0))).toString().padStart(places + 1, "0");
      const integer = places ? rounded.slice(0, -places) : rounded;
      const decimals = places ? rounded.slice(-places).replace(/0+$/, "") : "";
      const display = BigInt(integer).toLocaleString("en-GB") + (decimals ? "." + decimals : "");
      if (BigInt(rounded) > BigInt(0) && display.length <= maxCharacters) return display;
    }
  }
  if (whole.length > 12 || (whole === "0" && fraction.search(/[1-9]/) >= 6) || formatted.length > maxCharacters) {
    const exponent = whole === "0" ? -fraction.search(/[1-9]/) - 1 : whole.length - 1;
    const tail = significant.slice(1, 7).replace(/0+$/, "");
    return significant[0] + (tail ? "." + tail : "") + "e" + (exponent >= 0 ? "+" : "−") + Math.abs(exponent);
  }
  return formatted;
}


export function marketDisplayChange(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const magnitude = Math.abs(value);
  const display = magnitude > 0 && magnitude < 0.01 ? value.toPrecision(2) : value.toFixed(2);
  return `${value > 0 ? "+" : ""}${display}%`;
}

export function marketChartValue(value: number): string {
  if (value !== 0 && (Math.abs(value) < 0.000001 || Math.abs(value) >= 1e12)) {
    const [mantissa, exponent] = value.toExponential(6).split("e");
    return mantissa.replace(/\.?0+$/, "") + "e" + exponent.replace("-", "−");
  }
  return value.toFixed(7);
}



export interface MarketChartBar { open: number; high: number; low: number; close: number }
/**
 * Visual price range for daily candles. A wick reaching further past its body
 * than three typical daily ranges (at least half the bodies' span or 1% of
 * price) is clipped, so one outlier trade cannot flatten every other candle.
 * Exact highs and lows stay in the legend and the observations table.
 */
export function marketChartRange(bars: readonly MarketChartBar[]): { min: number; max: number; clipped: boolean } | null {
  const valid = bars.filter(bar => [bar.open, bar.high, bar.low, bar.close].every(value => Number.isFinite(value) && value > 0) && bar.low <= bar.high);
  if (!valid.length) return null;
  const ranges = valid.map(bar => bar.high - bar.low).sort((a, b) => a - b);
  const typical = ranges[Math.floor(ranges.length / 2)];
  const bodyLow = Math.min(...valid.map(bar => Math.min(bar.open, bar.close))), bodyHigh = Math.max(...valid.map(bar => Math.max(bar.open, bar.close)));
  const reach = Math.max(typical * 3, (bodyHigh - bodyLow) / 2, bodyHigh * 0.01);
  let min = Infinity, max = -Infinity, clipped = false;
  for (const bar of valid) {
    const low = Math.max(bar.low, Math.min(bar.open, bar.close) - reach), high = Math.min(bar.high, Math.max(bar.open, bar.close) + reach);
    clipped ||= low > bar.low || high < bar.high;
    min = Math.min(min, low);
    max = Math.max(max, high);
  }
  return { min, max, clipped };
}

/** Price-axis labels with one shared precision: the fewest decimals that show every tick. */
export function marketTickLabels(values: readonly number[]): string[] {
  const finite = values.filter(Number.isFinite), reference = Math.max(0, ...finite.map(Math.abs));
  if (reference >= 1e12 || (reference > 0 && reference < 1e-6)) return values.map(value => Number.isFinite(value) ? marketChartValue(value) : "");
  const places = (value: number) => {
    for (let digits = 0; digits < 10; digits++) {
      const scaled = value * 10 ** digits;
      if (Math.abs(scaled - Math.round(scaled)) <= 1e-6 * Math.max(1, Math.abs(scaled))) return digits;
    }
    return 10;
  };
  const digits = Math.max(0, ...finite.map(places));
  return values.map(value => Number.isFinite(value) ? value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "");
}

/** USD reference for an XLM-quoted price through the CEX XLM/USD quote; null for any other quote asset. */
export function marketQuoteUsd(price: string | null, counter: string, xlmUsd: number | null | undefined): number | null {
  if (counter !== "native" || price === null || typeof xlmUsd !== "number" || !Number.isFinite(xlmUsd) || xlmUsd <= 0) return null;
  const value = Number(price) * xlmUsd;
  return Number.isFinite(value) && value > 0 ? value : null;
}
/** Cents from $100, four significant digits from a cent ($1.000, $0.9997), three below. */
export const marketUsdDisplay = (value: number) => value.toLocaleString("en-US", value >= 100
  ? { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }
  : value >= 0.01 ? { style: "currency", currency: "USD", minimumSignificantDigits: 4, maximumSignificantDigits: 4 }
  : { style: "currency", currency: "USD", maximumSignificantDigits: 3 });

export interface MarketBookRow { level: MarketOrderBook["bids"][number]; price: number; base: number; quote: number; cumulative: number }
/**
 * Display rows for one side of the book in base and quote units, with base
 * depth accumulated from the best price outward. Horizon reports bid amounts
 * in the quote asset and ask amounts in the base asset; the source level stays
 * attached so exact values remain inspectable.
 */
export function marketBookSide(levels: MarketOrderBook["bids"], side: "bids" | "asks", count: number): MarketBookRow[] {
  let cumulative = 0;
  return levels.slice(0, count).map(level => {
    const price = Number(level.price_r.n) / Number(level.price_r.d), amount = Number(level.amount);
    const base = side === "bids" ? amount / price : amount, quote = side === "bids" ? amount : amount * price;
    cumulative += base;
    return { level, price, base, quote, cumulative };
  });
}
/** Rounded book quantity: compact from a million, two decimals from one, else significant digits. */
export function marketBookAmount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value >= 1e6) return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value);
  return value >= 1 ? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : value.toLocaleString("en-US", { maximumSignificantDigits: 4 });
}

/** Each trade's tick against the next older one (rows newest first), compared exactly as ratios. */
export function marketTradeTicks(rows: readonly { price: { n: string; d: string } }[]): ("up" | "down" | "flat")[] {
  return rows.map((row, index) => {
    const older = rows[index + 1];
    if (!older) return "flat";
    const newer = BigInt(row.price.n) * BigInt(older.price.d), previous = BigInt(older.price.n) * BigInt(row.price.d);
    return newer > previous ? "up" : newer < previous ? "down" : "flat";
  });
}
