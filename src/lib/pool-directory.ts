import {
  assetCode,
  assetKey,
  quoteInUsdc,
  type Pool,
  type PriceDay,
} from "./explorer-discovery";
import { validDay } from "./utc-day";
import { quoteInUsd } from "./cex-prices";
import { IS_MAINNET } from "./orion-origin.mjs";
import { isClassicPoolReservePair } from "./pool-reserves";
import { hasPoolIdentity } from "./pool-detail";
import { isUnsignedStellarAmount } from "./stellar-amount";

export interface PoolDirectoryRow extends Pool {
  pair: string;
  liquidity: number | null;
  ratio: number | null;
  trustlines: bigint | null;
}
export type PoolSort =
  | "liquidity-desc"
  | "liquidity-asc"
  | "trustlines-desc"
  | "trustlines-asc"
  | "pair";
export function poolQuote(days: PriceDay[]): PriceDay | null {
  const valid = days.filter(
    (day) =>
      typeof day.timestamp === "string" && validDay(day.timestamp.slice(0, 10)),
  );
  const last = [...valid].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp),
  )[0];
  if (
    !last ||
    valid.filter(
      (day) => day.timestamp.slice(0, 10) === last.timestamp.slice(0, 10),
    ).length !== 1
  )
    return null;
  return Array.isArray(last.breakdown) ? last : null;
}

const amount = (value: string) => {
  if (!isUnsignedStellarAmount(value)) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
};

export function poolDirectoryRows(
  pools: Pool[],
  quote: PriceDay | null,
  xlmUsd?: number | null,
): PoolDirectoryRow[] {
  return pools.map((pool) => {
    const hasPair = isClassicPoolReservePair(pool.reserves, true);
    const reserves = Array.isArray(pool.reserves)
      ? pool.reserves.filter((reserve) => typeof reserve?.asset === "string" && typeof reserve.amount === "string")
      : [];
    const quantities = reserves.map((reserve) => amount(reserve.amount));
    const valid =
      hasPair && reserves.length === 2 &&
      quantities.every((value) => value !== null);
    const values = valid && IS_MAINNET
      ? reserves.map((reserve, index) => {
          if (quantities[index] === 0) return 0;
          const price = xlmUsd === undefined ? quoteInUsdc(
            assetKey(reserve.asset),
            quote?.breakdown ?? [],
          ) : quoteInUsd(reserve.asset, quote?.breakdown ?? [], xlmUsd);
          const value =
            price !== null && price > 0 && Number.isFinite(price)
              ? quantities[index]! * price
              : null;
          return value !== null && Number.isFinite(value) ? value : null;
        })
      : [];
    const sum = values.reduce<number>(
      (total, value) => total + (value ?? 0),
      0,
    );
    const liquidity =
      values.length === 2 && values.every((value) => value !== null) && Number.isFinite(sum)
        ? sum
        : null;
    const ratio =
      valid && quantities[0]! > 0 && quantities[1]! > 0
        ? quantities[1]! / quantities[0]!
        : null;
    return {
      ...pool,
      reserves,
      pair: hasPair
        ? pool.reserves.map((reserve) => assetCode(reserve.asset)).join(" / ")
        : "Unknown pair",
      liquidity,
      ratio: ratio !== null && Number.isFinite(ratio) ? ratio : null,
      trustlines:
        typeof pool.total_trustlines === "string" &&
        /^\d+$/.test(pool.total_trustlines)
          ? BigInt(pool.total_trustlines)
          : null,
    };
  });
}

export function poolSummary(rows: PoolDirectoryRow[]): {
  liquidity: number | null;
  priced: number;
  trustlines: bigint | null;
} {
  const priced = rows.filter((row) => row.liquidity !== null);
  const total = priced.reduce((sum, row) => sum + row.liquidity!, 0);
  return {
    liquidity: priced.length && Number.isFinite(total) ? total : null,
    priced: priced.length,
    trustlines:
      rows.length && rows.every((row) => row.trustlines !== null)
        ? rows.reduce((sum, row) => sum + row.trustlines!, BigInt(0))
        : null,
  };
}

/**
 * Keeps only settled reads that returned the pool that was requested. Provider
 * data is untrusted: a record without the requested identity is unavailable,
 * not a pool, and must never reach sorting or valuation.
 */
export function verifiedPools(
  results: readonly PromiseSettledResult<unknown>[],
  ids: readonly string[],
): Pool[] {
  return results.flatMap((result, index) =>
    result.status === "fulfilled" && hasPoolIdentity(result.value, ids[index])
      ? [result.value as Pool]
      : [],
  );
}

export function visiblePools(
  rows: PoolDirectoryRow[],
  query: string,
  sort: PoolSort,
): PoolDirectoryRow[] {
  const q = query.trim().toLowerCase();
  return rows
    .filter((row) =>
      [row.id, row.pair, ...row.reserves.map((reserve) => reserve.asset)]
        .join(" ")
        .toLowerCase()
        .includes(q),
    )
    .sort((a, b) => {
      if (sort === "pair")
        return a.pair.localeCompare(b.pair) || a.id.localeCompare(b.id);
      const x = sort.startsWith("trustlines") ? a.trustlines : a.liquidity;
      const y = sort.startsWith("trustlines") ? b.trustlines : b.liquidity;
      if (x === null || y === null)
        return x === null && y === null
          ? a.id.localeCompare(b.id)
          : x === null
            ? 1
            : -1;
      const order = x > y ? 1 : x < y ? -1 : 0;
      return (
        order * (sort.endsWith("desc") ? -1 : 1) || a.id.localeCompare(b.id)
      );
    });
}
