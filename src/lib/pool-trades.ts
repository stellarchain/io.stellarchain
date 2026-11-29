import { z } from "zod";
import { assetKey, type Collection } from "./explorer-discovery";
import { tradeCoverage, tradeCursor, tradeCursorAdvances, tradeRecord, tradeSourceLink } from "./trade-evidence";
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

export function poolTradeRequest(url: URL) {
  const id = url.pathname.match(/^\/liquidity_pools\/([a-f0-9]{64})\/trades$/)?.[1];
  const params = url.searchParams, cursor = params.get("cursor");
  if (!id || params.get("limit") !== String(PAGE_SIZE) || params.get("order") !== "desc" ||
      params.size !== (cursor === null ? 2 : 3) || (cursor !== null && !tradeCursor.safeParse(cursor).success)) return null;
  return { id, cursor };
}

function poolTradeCursorAdvances(cursor: string, previous: string): boolean {
  // Orion lists newer operations first and orders the legs within them by position.
  return tradeCursorAdvances(cursor, previous, "desc", "asc");
}

function parseExecution(raw: unknown, id: string, base: string, counter: string): PoolExecution | null {
  const parsed = tradeRecord.safeParse(raw);
  if (!parsed.success) return null;
  const row = parsed.data;
  if (row.pool_id !== id) return null;
  const reversed = row.pair.base === counter && row.pair.counter === base;
  if (!reversed && (row.pair.base !== base || row.pair.counter !== counter)) return null;

  const baseUnits = parseUnsignedStellarAmount(row.base_amount);
  const counterUnits = parseUnsignedStellarAmount(row.counter_amount);
  if (!baseUnits || !counterUnits || baseUnits * BigInt(row.price.n) !== counterUnits * BigInt(row.price.d)) return null;

  return {
    id: row.id,
    operation: row.operation_id,
    closedAt: row.ledger_close_time,
    baseAmount: reversed ? row.counter_amount : row.base_amount,
    counterAmount: reversed ? row.base_amount : row.counter_amount,
    price: reversed ? { n: row.price.d, d: row.price.n } : row.price,
  };
}

export function parsePoolTradeSourcePage(raw: unknown, id: string, requestedCursor: string | null = null) {
  const parsed = pageSchema.safeParse(raw);
  if (!parsed.success) throw Error("Orion returned invalid pool trade history. Try again.");
  const { coverage, has_more, _links, _embedded } = parsed.data;
  if (!_embedded.records.length && has_more === true) throw Error("Orion returned an invalid pool trade window. Try again.");
  let cursor = requestedCursor;
  for (const row of _embedded.records) {
    if (cursor !== null && !poolTradeCursorAdvances(row.paging_token, cursor)) {
      throw Error("Orion returned an invalid pool trade cursor order. Try again.");
    }
    cursor = row.paging_token;
  }
  const tail = _embedded.records.at(-1)?.paging_token;
  const href = _links?.next?.href;
  if (href && tail && has_more !== false) {
    const next = tradeSourceLink(href);
    if (!next || next.pathname !== `/liquidity_pools/${id}/trades` || next.searchParams.getAll("cursor").length !== 1 || next.searchParams.get("cursor") !== tail) {
      throw Error("Orion returned an invalid pool trade continuation. Try again.");
    }
    return { _embedded, _links: { next: { href } }, coverage, has_more };
  }
  return { _embedded, coverage, has_more };
}

export function parsePoolTrades(raw: unknown, id: string, base: string, counter: string): PoolTradePage {
  const source = parsePoolTradeSourcePage(raw, id);
  // Orion can label another leg of a multi-hop payment with this pool's ID.
  // Keep its cursor so a page can advance even if every execution is omitted.
  const baseAsset = assetKey(base), counterAsset = assetKey(counter);
  const records = source._embedded.records.map(row => ({
    paging_token: row.paging_token,
    execution: parseExecution(row, id, baseAsset, counterAsset),
  }));
  return { ...source, _embedded: { records } };
}

export function validatePoolTradeContinuation(loaded: PoolTradePage, next: PoolTradePage) {
  const boundary = loaded._embedded.records.at(-1)?.paging_token;
  const first = next._embedded.records[0]?.paging_token;
  if (boundary && first && !poolTradeCursorAdvances(first, boundary)) {
    throw Error("Orion returned a non-advancing pool trade continuation. Try again.");
  }
}
