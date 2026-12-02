import { z } from "zod";
import { USDC, assetKey, type MarketPair } from "./explorer-discovery";
import { FIAT_CURRENCIES } from "./fiat-currency";
import type { HistoryReadControl } from "./history-control";
import { IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { parseUtcDay } from "./utc-day";

export { FIAT_CURRENCIES, type FiatCurrency } from "./fiat-currency";

const quoteSchema = z.enum([...FIAT_CURRENCIES, "BTC"]);
export type CexQuote = z.infer<typeof quoteSchema>;
export type CexInterval = "5m" | "15m" | "1h" | "4h" | "1d";
export type CexRange = "1" | "7" | "30" | "365" | "all";
export const CEX_LATEST = "/prices/cex/latest";
const CEX_CANDLES = "/prices/cex/candles";
export const CEX_INTERVAL_SECONDS = {
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1d": 86400,
};
const timestamp = z.string().datetime({ offset: true });
const positive = z.number().finite().positive();
const identity = z.object({
  stellar_asset: z.literal("native"),
  symbol: z.literal("XLM"),
});
const spot = z.object({
  price: positive,
  last_updated_at: timestamp,
  percent_change_24h: z.number().finite().optional(),
  volume_24h: z.number().finite().nonnegative().optional(),
  market_cap: z.number().finite().nonnegative().optional(),
});
const latestSchema = z.object({
  asset: identity,
  quote: z.object({
    usd: spot,
    btc: spot,
    eur: spot.optional().catch(undefined),
    gbp: spot.optional().catch(undefined),
  }),
  sync: z.object({ stale: z.boolean() }),
});
const candleSchema = z.object({
  timestamp,
  unix_ts: z.number().int().nonnegative(),
  time_close: timestamp,
  interval: z.enum(["5m", "15m", "1h", "4h", "1d"]),
  quote: quoteSchema,
  open: positive,
  high: positive,
  low: positive,
  close: positive,
  volume: z.number().finite().nonnegative().nullable().optional(),
});
const candlesSchema = latestSchema.extend({
  _embedded: z.object({ records: z.array(candleSchema).max(5000) }),
  coverage: z.object({
    from: timestamp,
    through: timestamp,
    complete: z.boolean(),
    interval: z.string(),
    quote: z.string(),
    total_records: z.number().int().nonnegative().safe().optional(),
  }),
  _links: z
    .object({ next: z.object({ href: z.string().max(4096) }).optional() })
    .optional(),
});
export type CexLatest = z.infer<typeof latestSchema>;
export type CexCandle = z.infer<typeof candleSchema>;
export function parseCexLatest(raw: unknown): CexLatest {
  const result = latestSchema.safeParse(raw);
  if (!result.success)
    throw new Error("Orion's XLM price could not be verified.");
  return result.data;
}

export function cexSpot(latest: CexLatest | undefined, quote: CexQuote) {
  return latest?.quote[quote.toLowerCase() as Lowercase<CexQuote>];
}

/** Candle requests made by the chart, account value history, and transaction value. */
export function cexCandleRequest(url: URL): { interval: CexInterval; quote: CexQuote } | null {
  if (url.pathname !== CEX_CANDLES) return null;
  const params = url.searchParams;
  const interval = params.get("interval"), currency = quoteSchema.safeParse(params.get("quote"));
  const order = params.get("order"), limit = params.get("limit"), cursor = params.get("cursor");
  if (interval === null || !Object.hasOwn(CEX_INTERVAL_SECONDS, interval) ||
    !currency.success ||
    (cursor !== null && (!/^(0|[1-9]\d{0,15})$/.test(cursor) || !Number.isSafeInteger(Number(cursor))))) return null;

  const quote = currency.data;
  const range = params.get("range"), from = parseUtcDay(params.get("from")), to = parseUtcDay(params.get("to"));
  const allHistory = range === "all";
  const hasDates = range === null && from !== null && to !== null && from <= to;
  // Charts and the converter's history read any quoted currency; Orion keeps daily candles for each.
  const chart = order === "desc" && limit === "5000" && (allHistory || hasDates);
  const account = hasDates && order === "asc" && quote === "USD" && interval === "1d" && limit === "5000";
  const transaction = hasDates && from === to && order === "asc" && quote !== "BTC" && interval === "15m" && limit === "100" && cursor === null;
  if ((!chart && !account && !transaction) || params.size !== (allHistory ? 5 : 6) + (cursor === null ? 0 : 1)) return null;
  return { interval: interval as CexInterval, quote };
}

export function parseCexCandles(
  raw: unknown,
  interval: CexInterval,
  quote: CexQuote,
) {
  const parsed = candlesSchema.safeParse(raw);
  if (!parsed.success)
    throw new Error("Orion's XLM candle history could not be verified.");
  const data = parsed.data;
  const records = [...data._embedded.records].sort(
    (a, b) => a.unix_ts - b.unix_ts,
  );
  if (
    data.coverage.interval !== interval ||
    data.coverage.quote !== quote ||
    Date.parse(data.coverage.from) > Date.parse(data.coverage.through) ||
    records.some(
      (bar, i) =>
        bar.interval !== interval ||
        bar.quote !== quote ||
        Date.parse(bar.timestamp) !== bar.unix_ts * 1000 ||
        Date.parse(bar.timestamp) < Date.parse(data.coverage.from) ||
        Date.parse(bar.timestamp) > Date.parse(data.coverage.through) ||
        Date.parse(bar.time_close) !==
          (bar.unix_ts + CEX_INTERVAL_SECONDS[interval]) * 1000 - 1000 ||
        bar.low > Math.min(bar.open, bar.close) ||
        bar.high < Math.max(bar.open, bar.close) ||
        (i > 0 && records[i - 1].unix_ts === bar.unix_ts),
    )
  )
    throw new Error("Orion returned inconsistent XLM candles.");
  return {
    records,
    next: data._links?.next?.href ?? null,
    coverage: data.coverage,
    quote: data.quote,
    stale: data.sync.stale,
  };
}

function candleQueryWithoutCursor(params: URLSearchParams) {
  const query = new URLSearchParams(params);
  query.delete("cursor");
  query.sort();
  return query.toString();
}

function candleHistoryWindow(params: URLSearchParams) {
  const from = params.get("from"), to = params.get("to");
  const requestedFrom = from === null ? null : Date.parse(from);
  const requestedTo = to === null ? null : Date.parse(to) + (/^\d{4}-\d{2}-\d{2}$/.test(to) ? 86400000 : 0);
  if (requestedFrom !== null && !Number.isFinite(requestedFrom) ||
    requestedTo !== null && !Number.isFinite(requestedTo) ||
    requestedFrom !== null && requestedTo !== null && requestedFrom >= requestedTo)
    throw Error("The candle history date window is inconsistent.");
  return { requestedFrom, requestedTo, query: candleQueryWithoutCursor(params) };
}

/** Verify the page against its request before reading or retaining its continuation. */
export function parseCexCandlePage(
  raw: unknown,
  current: URL,
  interval: CexInterval,
  quote: CexQuote,
  window = candleHistoryWindow(current.searchParams),
) {
  const page = parseCexCandles(raw, interval, quote);
  const cursor = current.searchParams.get("cursor"), ascending = current.searchParams.get("order") === "asc";
  for (const bar of page.records) {
    if (window.requestedFrom !== null && bar.unix_ts * 1000 < window.requestedFrom ||
      window.requestedTo !== null && bar.unix_ts * 1000 >= window.requestedTo)
      throw Error("Orion returned a candle outside the requested history window.");
    if (cursor && (ascending ? bar.unix_ts <= Number(cursor) : bar.unix_ts >= Number(cursor)))
      throw Error("The candle history continuation did not advance.");
  }
  if (!page.next) return page;
  const linked = new URL(page.next, ORION_ORIGIN);
  const nextCursors = linked.searchParams.getAll("cursor");
  const edge = ascending ? page.records.at(-1) : page.records[0];
  if (linked.origin !== ORION_ORIGIN || linked.username || linked.password || linked.hash ||
    linked.pathname !== current.pathname || candleQueryWithoutCursor(linked.searchParams) !== window.query ||
    !edge || nextCursors.length !== 1 || nextCursors[0] !== String(edge.unix_ts) || nextCursors[0] === cursor)
    throw Error("Orion returned an invalid candle history continuation.");
  return { ...page, next: linked.pathname + linked.search };
}

/** Request-sized pages are not a limit on the selected historical window. */
export type CexHistoryControl = HistoryReadControl;
export async function loadCexCandleHistory(
  path: string,
  interval: CexInterval,
  quote: CexQuote,
  read: (path: string) => Promise<unknown>,
  control: CexHistoryControl = {},
) {
  const initial = new URL(path, ORION_ORIGIN);
  if (initial.origin !== ORION_ORIGIN || initial.pathname !== CEX_CANDLES ||
    initial.searchParams.get("interval") !== interval || initial.searchParams.get("quote") !== quote)
    throw Error("The candle history request is inconsistent.");
  const window = candleHistoryWindow(initial.searchParams);
  const seen = new Set<string>();
  const records = new Map<number, CexCandle>();
  let next: string | null = initial.pathname + initial.search;
  let first: ReturnType<typeof parseCexCandlePage> | undefined;
  let stale = false, complete = true;
  while (next) {
    control.signal?.throwIfAborted();
    await control.beforePage?.();
    control.signal?.throwIfAborted();
    if (seen.has(next)) throw Error("The candle history continuation did not advance.");
    seen.add(next);
    const current = new URL(next, ORION_ORIGIN);
    const raw = await read(next);
    control.signal?.throwIfAborted();
    const page = parseCexCandlePage(raw, current, interval, quote, window);
    first ??= page;
    stale ||= page.stale;
    complete &&= page.coverage.complete;
    if (page.coverage.from !== first.coverage.from || page.coverage.through !== first.coverage.through ||
      page.coverage.total_records !== first.coverage.total_records)
      throw Error("Orion returned inconsistent candle history coverage. Please try again.");
    for (const bar of page.records) {
      if (records.has(bar.unix_ts)) throw Error("Orion returned inconsistent candle history pages.");
      records.set(bar.unix_ts, bar);
    }
    next = page.next;
  }
  if (first?.coverage.total_records !== undefined && records.size !== first.coverage.total_records)
    throw Error("Orion's candle history is incomplete: the reported index needs a valid continuation.");
  const ordered = [...records.values()].sort((a, b) => a.unix_ts - b.unix_ts), sampled = interval === "5m";
  return { ...first!, records: sampled ? cexSampleCandles(ordered) : ordered,
    coverage: { ...first!.coverage, complete }, next: null, stale, sampled };
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString().replace(".000Z", "Z");
/**
 * Orion's 5-minute CEX series holds price samples (open = high = low = close)
 * taken one to five minutes apart, each stamped with an overlapping 5-minute
 * window. Candles come from grouping the samples into aligned 5-minute UTC
 * buckets: the first sample opens, the last closes and the extremes bound high
 * and low, so highs and lows cover sampled prices only. The samples' volume is
 * a rolling 24h figure, not the bucket's, so it is dropped.
 */
export function cexSampleCandles(samples: readonly CexCandle[]): CexCandle[] {
  const buckets = new Map<number, CexCandle>();
  for (const sample of [...samples].sort((a, b) => a.unix_ts - b.unix_ts)) {
    const start = Math.floor(sample.unix_ts / 300) * 300, bar = buckets.get(start);
    if (!bar) buckets.set(start, { ...sample, unix_ts: start, timestamp: iso(start), time_close: iso(start + 299), interval: "5m", volume: null });
    else { bar.high = Math.max(bar.high, sample.high); bar.low = Math.min(bar.low, sample.low); bar.close = sample.close; }
  }
  return [...buckets.values()];
}

/** USD to five decimals; BTC to eight or more, as the reference is quoted. */
export const cexPriceLabel = (value: number, quote: CexQuote) => value.toLocaleString("en-US", {
  minimumFractionDigits: quote === "BTC" ? 8 : 5,
  maximumFractionDigits: quote === "BTC" ? 12 : 5,
});
export function candlePath(
  interval: CexInterval,
  quote: CexQuote,
  range: CexRange,
  now: number,
): string {
  const params = new URLSearchParams({
    interval,
    quote,
    order: "desc",
    limit: "5000",
  });
  if (range === "all") params.set("range", "all");
  else {
    params.set(
      "from",
      new Date(now - (Number(range) - 1) * 86400000).toISOString().slice(0, 10),
    );
    params.set("to", new Date(now).toISOString().slice(0, 10));
  }
  return CEX_CANDLES + "?" + params;
}
export function historicalReference(records: CexCandle[], at: string) {
  const time = Date.parse(at) / 1000;
  if (!Number.isFinite(time)) return null;
  const bar = records.find(
    (bar) =>
      bar.unix_ts <= time &&
      time < bar.unix_ts + CEX_INTERVAL_SECONDS[bar.interval],
  );
  return bar ? { price: bar.open, timestamp: bar.timestamp } : null;
}
const SCALE = BigInt("1000000000000000000");
/** Fixed-point reference arithmetic. Chain quantities never pass through Number. */
export function decimalUnits(value: string): bigint | null {
  if (value.length > 96 || !/^\d+(\.\d+)?(e[+-]?\d{1,3})?$/i.test(value))
    return null;
  const [coefficient, exponent = "0"] = value.toLowerCase().split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const shift = 18 + Number(exponent) - fraction.length;
  if (Math.abs(shift) > 100) return null;
  const digits = BigInt(whole + fraction);
  return shift >= 0
    ? digits * BigInt(10) ** BigInt(shift)
    : digits / BigInt(10) ** BigInt(-shift);
}
export function referenceValue(amount: string, price: string): bigint | null {
  const a = decimalUnits(amount),
    p = decimalUnits(price);
  return a !== null && p !== null && p > BigInt(0) ? (a * p) / SCALE : null;
}
export function quoteInXlm(asset: string, pairs: MarketPair[]): number | null {
  const key = assetKey(asset);
  if (key === "native") return 1;
  const rate = (from: string, to: string) => {
    const direct = pairs.find(
      (p) =>
        p.base_asset === from &&
        p.counter_asset === to &&
        Number.isFinite(Number(p.value)) &&
        Number(p.value) > 0,
    );
    if (direct) return Number(direct.value);
    const inverse = pairs.find(
      (p) =>
        p.base_asset === to &&
        p.counter_asset === from &&
        Number.isFinite(Number(p.value)) &&
        Number(p.value) > 0,
    );
    return inverse ? 1 / Number(inverse.value) : null;
  };
  const direct = rate(key, "native");
  if (direct !== null) return direct;
  const nativeInUsdc = rate("native", USDC),
    assetInUsdc = key === USDC ? 1 : rate(key, USDC);
  const result =
    nativeInUsdc !== null && assetInUsdc !== null
      ? assetInUsdc / nativeInUsdc
      : null;
  return result !== null && Number.isFinite(result) && result > 0
    ? result
    : null;
}
export function quoteInUsd(
  asset: string,
  pairs: MarketPair[],
  xlmUsd: number | null,
): number | null {
  if (!IS_MAINNET) return null;
  const xlm = quoteInXlm(asset, pairs);
  const value = xlm !== null && xlmUsd !== null ? xlm * xlmUsd : null;
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}
export function quoteIsStale(quote: CexLatest, now: number, currency: CexQuote = "USD") {
  const selected = cexSpot(quote, currency);
  if (!selected) return true;
  const at = Date.parse(selected.last_updated_at);
  return quote.sync.stale || now - at > 15 * 60000 || at > now + 60000;
}
