import { z } from "zod";
import { operationDetailId } from "./operation-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { issuedAssetId } from "./stellar-model";

export const marketDecimal = z.string().max(100).regex(/^\d+(?:\.\d+)?$/);
export const marketInteger = z.union([z.string().max(40).regex(/^\d+$/), z.number().int().nonnegative().safe().transform(String)]);
const positiveInteger = marketInteger.refine(value => BigInt(value) > BigInt(0));
export const marketRatio = z.object({ n: positiveInteger, d: positiveInteger });
export const marketAssetType = z.enum(["native", "credit_alphanum4", "credit_alphanum12"]);

/** Compare a decimal quote with its exact ratio, rounding halfway values up. */
export function matchesRoundedMarketRatio(price: string, ratio: { n: string | bigint; d: string | bigint }, precision = 7): boolean {
  const [whole, fraction = ""] = price.split(".");
  const places = Math.max(fraction.length, precision);
  const denominator = BigInt(ratio.d);
  const scaledNumerator = BigInt(ratio.n) * BigInt(10) ** BigInt(places);
  const rounded = (scaledNumerator + denominator / BigInt(2)) / denominator;
  return rounded === BigInt(whole + fraction.padEnd(places, "0"));
}

export const tradeCursor = z.string().max(100).regex(/^\d+-\d+$/);
export const tradeCoverage = z.looseObject({
  complete: z.boolean().optional(),
  reason: z.string().max(200).optional(),
  retained_from: recordedChainTime.optional(),
});

/** Compare admitted cursors by operation and then by trade position, without rounding. */
function compareTradeCursors(left: string, right: string, reversePosition = false): bigint {
  const [leftOperation, leftTrade] = left.split("-").map(BigInt);
  const [rightOperation, rightTrade] = right.split("-").map(BigInt);
  const operationDelta = leftOperation - rightOperation;
  if (operationDelta !== BigInt(0)) return operationDelta;
  return reversePosition ? rightTrade - leftTrade : leftTrade - rightTrade;
}

type TradeOrder = "asc" | "desc";

export function tradeCursorAdvances(cursor: string, previous: string, order: TradeOrder, positionOrder = order): boolean {
  const delta = compareTradeCursors(cursor, previous, order !== positionOrder);
  return order === "asc" ? delta > BigInt(0) : delta < BigInt(0);
}

export function tradeSourceLink(href: string): URL | null {
  try {
    const url = new URL(href, ORION_ORIGIN);
    return url.origin === ORION_ORIGIN ? url : null;
  } catch {
    return null;
  }
}

export function tradeAssetIdentity(type: string | null, code?: string | null, issuer?: string | null): string | null {
  if (type === "native") return !code && !issuer ? "native" : null;
  return type === "credit_alphanum4" || type === "credit_alphanum12" ? issuedAssetId(code, issuer, type) : null;
}

export const tradeRecord = z.object({
  id: tradeCursor, paging_token: tradeCursor,
  base_asset_type: marketAssetType, base_asset_code: z.string().optional(), base_asset_issuer: z.string().optional(),
  counter_asset_type: marketAssetType, counter_asset_code: z.string().optional(), counter_asset_issuer: z.string().optional(),
  base_amount: marketDecimal, counter_amount: marketDecimal, price: marketRatio, base_is_seller: z.boolean(),
  ledger_close_time: recordedChainTime, trade_type: z.enum(["orderbook", "liquidity_pool"]),
  base_liquidity_pool_id: z.string().regex(/^[a-f\d]{64}$/).optional(),
  counter_liquidity_pool_id: z.string().regex(/^[a-f\d]{64}$/).optional(),
  _links: z.object({ operation: z.object({ href: z.string().max(4096) }) }),
}).transform((row, context) => {
  const operation = operationDetailId(row.id.split("-", 1)[0]);
  const link = tradeSourceLink(row._links.operation.href);
  const linked = operationDetailId(link?.pathname.match(/^\/operations\/(\d+)$/)?.[1]);
  if (!operation || operation !== linked || compareTradeCursors(row.id, row.paging_token) !== BigInt(0)) {
    context.addIssue({ code: "custom", message: "The trade identity, cursor and operation must agree." });
    return z.NEVER;
  }
  const base = tradeAssetIdentity(row.base_asset_type, row.base_asset_code, row.base_asset_issuer);
  const counter = tradeAssetIdentity(row.counter_asset_type, row.counter_asset_code, row.counter_asset_issuer);
  if (!base || !counter || base === counter) {
    context.addIssue({ code: "custom", message: "The trade assets must be consistent and distinct." });
    return z.NEVER;
  }
  const pool = row.base_liquidity_pool_id ?? row.counter_liquidity_pool_id;
  if ((row.base_liquidity_pool_id && row.counter_liquidity_pool_id) || (pool && row.trade_type !== "liquidity_pool")) {
    context.addIssue({ code: "custom", message: "The trade venue conflicts with its pool identity." });
    return z.NEVER;
  }
  return { ...row, operation_id: operation, pair: { base, counter }, pool_id: pool };
});
