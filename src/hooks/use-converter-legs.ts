"use client";

import { useCallback, useMemo } from "react";
import { DAY } from "@/lib/asset-price-history";
import { candlePath, cexSpot, parseCexCandlePage, quoteIsStale, type CexRange } from "@/lib/cex-prices";
import {
  XLM_LEG, bookMidpoint, decimalRatio, multiply, parseConverterUnit, referenceLeg, unitCode, unitParam,
  type ConverterUnit, type Leg, type RateSource, type Ratio,
} from "@/lib/converter";
import { USDC } from "@/lib/explorer-discovery";
import {
  MAX_ORDER_BOOK_LEVELS, marketHistoryWindowPath, marketOrderBookPath, parseMarketHistory, parseMarketOrderBook,
} from "@/lib/market-detail";
import { IS_MAINNET, ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { useCexLatest } from "./use-cex-prices";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

type Observation = { rate: Ratio; source: RateSource };
/** Past this spread a book's midpoint says little; the day's trades say more. */
const WIDE_SPREAD = 0.05;

/** The book's best levels, read afresh each time: a mid-market rate is live or it is nothing. */
async function bookRate(base: string, counter: string): Promise<Observation | null> {
  const pair = { base, counter }, path = marketOrderBookPath(pair, 1);
  const read = await cachedRead(path, true, (value, startedAt) => ({ book: parseMarketOrderBook(value, pair, 1), startedAt }));
  const quote = bookMidpoint(read.book);
  return quote && { rate: quote.mid, source: { kind: "book", base, counter, spread: quote.spread, at: read.startedAt } };
}

/** The latest UTC day's average trade price this week, AMM trades included. */
async function tradeRate(base: string, counter: string, fresh: boolean): Promise<Observation | null> {
  const today = Math.floor(Date.now() / DAY) * DAY;
  const path = marketHistoryWindowPath({ base, counter }, today - 6 * DAY, today + DAY, DAY, { limit: 1, order: "desc" });
  const bucket = await cachedRead(path, fresh, (raw) => parseMarketHistory(raw, path).records[0]);
  const rate = bucket ? decimalRatio(bucket.avg) : null;
  return bucket && rate && rate.n > BigInt(0)
    ? { rate, source: { kind: "trades", base, counter, day: Number(bucket.timestamp) } }
    : null;
}

async function pairRate(base: string, counter: string, fresh: boolean): Promise<Observation | null> {
  const book = await bookRate(base, counter);
  if (book && book.source.kind === "book" && book.source.spread <= WIDE_SPREAD) return book;
  return (await tradeRate(base, counter, fresh)) ?? book;
}

/** XLM per unit of an issued asset: its XLM market, or its USDC market crossed with USDC's. */
async function assetLeg(id: string, fresh: boolean): Promise<Leg | null> {
  if (id === "native") return XLM_LEG;
  const direct = await pairRate(id, "native", fresh);
  if (direct) return { xlm: direct.rate, sources: [direct.source] };
  if (!IS_MAINNET || id === USDC) return null;
  const [viaUsdc, usdc] = await Promise.all([pairRate(id, USDC, fresh), assetLeg(USDC, fresh)]);
  return viaUsdc && usdc ? { xlm: multiply(viaUsdc.rate, usdc.xlm), sources: [viaUsdc.source, ...usdc.sources] } : null;
}

export type LegState =
  | { status: "ready"; leg: Leg }
  | { status: "loading" }
  | { status: "unavailable"; reason: string }
  | { status: "error"; reason: string; retry: () => void };

/** Each unit's leg, read together: CEX quotes for currencies, the DEX for assets. */
export function useConverterLegs(units: readonly ConverterUnit[]) {
  const wantsReference = units.some((unit) => unit.kind === "reference");
  const cex = useCexLatest(wantsReference);
  const ids = [...new Set(units.flatMap((unit) => (unit.kind === "asset" && unit.id !== "native" ? [unit.id] : [])))].sort().join(",");
  const assets = useMemo(() => (ids ? ids.split(",") : []), [ids]);
  const loader = useCallback(async (fresh: boolean) => {
    const legs = await Promise.all(assets.map((id) => assetLeg(id, fresh)));
    return new Map(assets.map((id, index) => [id, legs[index]]));
  }, [assets]);
  const read = useExplorerQuery(ids ? `converter-legs:${ids}` : null, loader, { refreshInterval: 30000 });

  const legOf = useCallback((unit: ConverterUnit): LegState => {
    if (unit.kind === "asset" && unit.id === "native") return { status: "ready", leg: XLM_LEG };
    if (unit.kind === "reference") {
      if (!IS_MAINNET) return { status: "unavailable", reason: "Reference prices for XLM are published on Mainnet only." };
      if (!cex.data) {
        return cex.error ? { status: "error", reason: "Orion's XLM price could not be read.", retry: cex.retry } : { status: "loading" };
      }
      const spot = cexSpot(cex.data, unit.code);
      const leg = spot && referenceLeg(unit.code, spot.price, spot.last_updated_at,
        cex.stale || quoteIsStale(cex.data, cex.updatedAt ?? Date.now(), unit.code));
      return leg ? { status: "ready", leg } : { status: "unavailable", reason: `Orion has no current XLM quote in ${unit.code}.` };
    }
    const data = read.data;
    if (!data?.has(unit.id)) {
      return read.error && !read.loading
        ? { status: "error", reason: "The Stellar DEX could not be read.", retry: read.retry }
        : { status: "loading" };
    }
    const leg = data.get(unit.id);
    return leg
      ? { status: "ready", leg }
      : { status: "unavailable", reason: `No Stellar DEX market prices ${unitCode(unit)} this week.` };
  }, [cex.data, cex.error, cex.retry, cex.stale, cex.updatedAt, read.data, read.error, read.loading, read.retry]);

  return { legOf, stale: read.stale || cex.quoteStale, refreshing: read.refreshing };
}

export type OrderBookReading = { levels: ReturnType<typeof parseMarketOrderBook>; startedAt: number };

/** The direct order book between two assets, deep enough to size a fill. */
export function useConverterBook(base: string | null, counter: string | null) {
  const pair = useMemo(() => (base && counter && base !== counter ? { base, counter } : null), [base, counter]);
  const path = pair ? marketOrderBookPath(pair, MAX_ORDER_BOOK_LEVELS) : null;
  // Each poll reads the book afresh, as the market page's book does.
  const loader = useCallback(
    () => cachedRead(path!, true, (value, startedAt): OrderBookReading => ({
      levels: parseMarketOrderBook(value, pair!, MAX_ORDER_BOOK_LEVELS), startedAt,
    })),
    [path, pair],
  );
  return useExplorerQuery(path, loader, { refreshInterval: 15000 });
}

/** XLM per unit on each UTC day, as a float: the chart is a visual summary. */
type DailyLeg = Map<string, number>;

async function marketDaily(base: string, counter: string, from: number, to: number, fresh: boolean): Promise<DailyLeg> {
  const path = marketHistoryWindowPath({ base, counter }, from, to, DAY, { order: "asc", limit: 200 });
  const history = await cachedRead(path, fresh, (raw) => parseMarketHistory(raw, path));
  return new Map(history.points.flatMap((point) => (point.value === null ? [] : [[point.date, point.value] as const])));
}

async function dailyLeg(unit: ConverterUnit, days: ConverterHistoryDays, fresh: boolean): Promise<DailyLeg | "xlm"> {
  if (unit.kind === "reference") {
    const path = candlePath("1d", unit.code, String(days) as CexRange, Date.now());
    const page = await cachedRead(path, fresh, (raw) => parseCexCandlePage(raw, new URL(path, ORION_ORIGIN), "1d", unit.code));
    return new Map(page.records.map((bar) => [bar.timestamp.slice(0, 10), 1 / bar.close]));
  }
  if (unit.id === "native") return "xlm";
  const today = Math.floor(Date.now() / DAY) * DAY, from = today - (days - 1) * DAY, to = today + DAY;
  const direct = await marketDaily(unit.id, "native", from, to, fresh);
  if (direct.size || !IS_MAINNET || unit.id === USDC) return direct;
  const [viaUsdc, usdc] = await Promise.all([marketDaily(unit.id, USDC, from, to, fresh), marketDaily(USDC, "native", from, to, fresh)]);
  return new Map([...viaUsdc].flatMap(([day, value]) => (usdc.has(day) ? [[day, value * usdc.get(day)!] as const] : [])));
}

export type ConverterHistoryDays = 7 | 30;
export interface HistoryPoint { label: string; value: number | null; provisional?: boolean }

/** Units of `to` per `from` on each of the last `days` UTC days; a day either side lacks is a gap. */
export function useConverterHistory(from: ConverterUnit, to: ConverterUnit, days: ConverterHistoryDays) {
  const fromParam = unitParam(from), toParam = unitParam(to);
  const reference = from.kind === "reference" || to.kind === "reference";
  const key = !IS_MAINNET && reference ? null : `converter-history:${fromParam}:${toParam}:${days}`;
  const loader = useCallback(async (fresh: boolean) => {
    const [a, b] = await Promise.all([fromParam, toParam].map((param) => dailyLeg(parseConverterUnit(param)!, days, fresh)));
    const today = Math.floor(Date.now() / DAY) * DAY;
    const points: HistoryPoint[] = [];
    for (let at = today - (days - 1) * DAY; at <= today; at += DAY) {
      const day = new Date(at).toISOString().slice(0, 10);
      const x = a === "xlm" ? 1 : a.get(day), y = b === "xlm" ? 1 : b.get(day);
      const value = x !== undefined && y !== undefined && y > 0 ? x / y : null;
      points.push({ label: day, value: value !== null && Number.isFinite(value) && value > 0 ? value : null, provisional: at === today });
    }
    return points;
  }, [fromParam, toParam, days]);
  return useExplorerQuery(key, loader, { refreshInterval: 300000 });
}
