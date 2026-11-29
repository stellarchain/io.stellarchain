import { z } from "zod";
import { assetParams } from "./asset-price-history";
import type { Collection } from "./explorer-discovery";
import { tradeCoverage, tradeCursor, tradeRecord } from "./market-detail";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { parseUnsignedStellarAmount } from "./stellar-amount";

const PAGE_SIZE = 25;
const pageSchema = z.object({
  _embedded: z.object({
    records: z.array(z.object({ paging_token: tradeCursor }).passthrough()).max(PAGE_SIZE),
  }),
  _links: z.object({ next: z.object({ href: z.string().max(4096) }).nullish() }).optional(),
  coverage: tradeCoverage.nullish(),
  has_more: z.boolean().optional(),
});

export interface PoolExecution {
  id: string;
  operation: string;
  closedAt: string;
  baseAmount: string;
  counterAmount: string;
  price: { n: string; d: string };
}

export type PoolTradePage = Collection<{
  paging_token: string;
  execution: PoolExecution | null;
}> & Pick<z.infer<typeof pageSchema>, "coverage" | "has_more">;

export function poolTradesPath(id: string): string {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid liquidity pool ID.");
  return `/liquidity_pools/${id}/trades?limit=${PAGE_SIZE}&order=desc`;
}

/** Compare admitted cursors by operation, then by the trade's position in that operation. */
function comparePoolTradeCursors(left: string, right: string): bigint {
  const [leftOperation, leftTrade] = left.split("-").map(BigInt);
  const [rightOperation, rightTrade] = right.split("-").map(BigInt);
  const operationDelta = leftOperation - rightOperation;
  return operationDelta === BigInt(0) ? leftTrade - rightTrade : operationDelta;
}

function parseExecution(raw: unknown, id: string, base: string, counter: string): PoolExecution | null {
  const parsed = tradeRecord.safeParse(raw);
  if (!parsed.success) return null;
  const row = parsed.data;
  if (
    row.trade_type !== "liquidity_pool" ||
    comparePoolTradeCursors(row.id, row.paging_token) !== BigInt(0) ||
    (row.base_liquidity_pool_id ?? row.counter_liquidity_pool_id) !== id ||
    (row.base_liquidity_pool_id && row.counter_liquidity_pool_id)
  ) return null;

  const matches = (side: "base" | "counter", reserve: string) => {
    const params = assetParams(side, reserve);
    return row[`${side}_asset_type`] === params[`${side}_asset_type`] &&
      (row[`${side}_asset_code`] || undefined) === params[`${side}_asset_code`] &&
      (row[`${side}_asset_issuer`] || undefined) === params[`${side}_asset_issuer`];
  };
  const reversed = matches("base", counter) && matches("counter", base);
  if (!reversed && !(matches("base", base) && matches("counter", counter))) return null;

  const operation = row.id.split("-")[0];
  const operationUrl = parseOrionLink(row._links.operation.href);
  if (!operationUrl || operationUrl.pathname !== `/operations/${operation}`) return null;

  const baseUnits = parseUnsignedStellarAmount(row.base_amount);
  const counterUnits = parseUnsignedStellarAmount(row.counter_amount);
  if (!baseUnits || !counterUnits || baseUnits * BigInt(row.price.n) !== counterUnits * BigInt(row.price.d)) return null;

  return {
    id: row.id,
    operation,
    closedAt: row.ledger_close_time,
    baseAmount: reversed ? row.counter_amount : row.base_amount,
    counterAmount: reversed ? row.base_amount : row.counter_amount,
    price: reversed ? { n: row.price.d, d: row.price.n } : row.price,
  };
}

function parseOrionLink(href: string): URL | null {
  try {
    const url = new URL(href, ORION_ORIGIN);
    return url.origin === ORION_ORIGIN ? url : null;
  } catch {
    return null;
  }
}

export function parsePoolTrades(raw: unknown, id: string, base: string, counter: string): PoolTradePage {
  const parsed = pageSchema.safeParse(raw);
  if (!parsed.success) throw Error("Orion returned invalid pool trade history. Try again.");
  const { coverage, has_more, _links, _embedded } = parsed.data;
  // Orion can label another leg of a multi-hop payment with this pool's ID.
  // Keep its cursor so a page can advance even if every execution is omitted.
  const records = _embedded.records.map((row, index, source) => {
    const previous = source[index - 1]?.paging_token;
    if (previous && comparePoolTradeCursors(row.paging_token, previous) >= BigInt(0)) {
      throw Error("Orion returned an invalid pool trade cursor order. Try again.");
    }
    return {
      paging_token: row.paging_token,
      execution: parseExecution(row, id, base, counter),
    };
  });
  const cursor = records.at(-1)?.paging_token;
  const href = _links?.next?.href;
  if (href && cursor && has_more !== false) {
    const next = parseOrionLink(href);
    if (!next || next.pathname !== `/liquidity_pools/${id}/trades` || next.searchParams.get("cursor") !== cursor) {
      throw Error("Orion returned an invalid pool trade continuation. Try again.");
    }
    return { _embedded: { records }, _links: { next: { href } }, coverage, has_more };
  }
  return { _embedded: { records }, coverage, has_more };
}

export function validatePoolTradeContinuation(loaded: PoolTradePage, next: PoolTradePage) {
  const boundary = loaded._embedded.records.at(-1)?.paging_token;
  const first = next._embedded.records[0]?.paging_token;
  if (boundary && first && comparePoolTradeCursors(first, boundary) >= BigInt(0)) {
    throw Error("Orion returned a non-advancing pool trade continuation. Try again.");
  }
}
