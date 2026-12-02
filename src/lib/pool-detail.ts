import {
  assetKey,
  quoteInUsdc,
  type Pool,
  type PriceDay,
  type MarketPair,
} from "./explorer-discovery";
import { dayOffset, validDay } from "./utc-day";
import { quoteInUsd } from "./cex-prices";
import { IS_MAINNET } from "./orion-origin.mjs";
import { formatStellarAmount, isClassicLedgerAmount, parseClassicLedgerAmount, STROOPS_PER_UNIT } from "./stellar-amount";
import { classifyClassicPoolReserves, hasInvalidClassicPoolAmounts } from "./pool-reserves";
import { isPoolId } from "./stellar-model";
export interface PoolDetailRecord extends Pool {
  type?: string;
  latest_ledger?: number;
  coverage?: {
    complete?: boolean;
    state_fresh?: boolean;
    latest_ledger?: number;
  };
}
const positive = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value > 0;

export function hasPoolIdentity(value: unknown, id: string): value is { id: string } {
  return isPoolId(id) && value !== null && typeof value === "object" && !Array.isArray(value) &&
    (value as { id?: unknown }).id === id;
}

export function classifyPoolDetail(value: unknown, id: string) {
  if (!hasPoolIdentity(value, id)) return "invalid";
  const { reserves } = value as { reserves?: unknown };
  const pair = classifyClassicPoolReserves(id, value);
  if (pair === "contradictory" || hasInvalidClassicPoolAmounts(value)) return "invalid";
  return pair === "matched" && Array.isArray(reserves) &&
    reserves.every(reserve => isClassicLedgerAmount(reserve.amount)) ? "verified" : "incomplete";
}

export function parsePoolDetail(value: unknown, id: string): PoolDetailRecord {
  if (classifyPoolDetail(value, id) !== "verified") {
    throw new Error("The source did not return a valid record for this pool. Please try again.");
  }
  return value as PoolDetailRecord;
}

export function poolShareAmounts(pool: Pool): (string | null)[] {
  const supply = parseClassicLedgerAmount(pool.total_shares);
  return pool.reserves.map((reserve) => {
    if (supply === null || supply <= BigInt(0)) return null;
    const units = parseClassicLedgerAmount(reserve.amount);
    return units === null ? null : formatStellarAmount((units * STROOPS_PER_UNIT) / supply);
  });
}

export function poolReserveValues(
  pool: Pool,
  quote: PriceDay | null,
  xlmUsd?: number | null,
): { values: (number | null)[]; shares: (number | null)[] } {
  const values = pool.reserves.map((reserve) => {
    if (!IS_MAINNET || !isClassicLedgerAmount(reserve.amount)) return null;
    const amount = Number(reserve.amount);
    if (amount === 0) return 0;
    const price = xlmUsd === undefined ? quoteInUsdc(assetKey(reserve.asset), quote?.breakdown ?? []) : quoteInUsd(reserve.asset, quote?.breakdown ?? [], xlmUsd);
    const value = positive(price) ? amount * price : null;
    return value !== null && Number.isFinite(value) ? value : null;
  });
  const sum = values.reduce<number>((total, value) => total + (value ?? 0), 0);
  const full =
    values.every((value) => value !== null) && Number.isFinite(sum) && sum > 0;
  return {
    values,
    shares: values.map((value) => (full ? (value! / sum) * 100 : null)),
  };
}

export function poolReferenceRate(
  base: string,
  counter: string,
  pairs: MarketPair[],
): number | null {
  const a = assetKey(base),
    b = assetKey(counter);
  const direct = pairs.find(
    (pair) =>
      pair.base_asset === a &&
      pair.counter_asset === b &&
      positive(Number(pair.value)),
  );
  if (direct) return Number(direct.value);
  const inverse = pairs.find(
    (pair) =>
      pair.base_asset === b &&
      pair.counter_asset === a &&
      positive(Number(pair.value)),
  );
  if (inverse && positive(1 / Number(inverse.value)))
    return 1 / Number(inverse.value);
  const av = quoteInUsdc(a, pairs),
    bv = quoteInUsdc(b, pairs);
  const result = positive(av) && positive(bv) ? av / bv : null;
  return positive(result) ? result : null;
}

export function poolReferenceWindow(
  base: string,
  counter: string,
  days: PriceDay[],
  count: number,
): { date: string; value: number | null; provisional: boolean }[] {
  const byDate = new Map<string, PriceDay | null>();
  for (const day of days) {
    const date =
      typeof day.timestamp === "string" ? day.timestamp.slice(0, 10) : "";
    if (validDay(date)) byDate.set(date, byDate.has(date) ? null : day);
  }
  const dates = [...byDate.keys()].sort(),
    last = dates.at(-1);
  if (!last) return [];
  const start = dayOffset(last, 1 - count),
    first = dates[0] > start ? dates[0] : start;
  const points = [];
  for (let date = first; date <= last; date = dayOffset(date, 1)) {
    const day = byDate.get(date);
    points.push({
      date,
      value:
        day && Array.isArray(day.breakdown)
          ? poolReferenceRate(base, counter, day.breakdown)
          : null,
      provisional: day?.complete === false,
    });
  }
  return points;
}
