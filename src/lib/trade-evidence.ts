import { z } from "zod";
import { operationDetailId } from "./operation-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";

export const marketDecimal = z.string().max(100).regex(/^\d+(?:\.\d+)?$/);
export const marketInteger = z.union([z.string().max(40).regex(/^\d+$/), z.number().int().nonnegative().safe().transform(String)]);
const positiveInteger = marketInteger.refine(value => BigInt(value) > BigInt(0));
export const marketRatio = z.object({ n: positiveInteger, d: positiveInteger });
export const marketAssetType = z.enum(["native", "credit_alphanum4", "credit_alphanum12"]);

export const tradeCursor = z.string().max(100).regex(/^\d+-\d+$/);
export const tradeCoverage = z.object({
  complete: z.boolean().optional(),
  reason: z.string().max(200).optional(),
  retained_from: recordedChainTime.optional(),
});

/** Compare admitted cursors by operation and then by trade position, without rounding. */
export function compareTradeCursors(left: string, right: string): bigint {
  const [leftOperation, leftTrade] = left.split("-").map(BigInt);
  const [rightOperation, rightTrade] = right.split("-").map(BigInt);
  const operationDelta = leftOperation - rightOperation;
  return operationDelta === BigInt(0) ? leftTrade - rightTrade : operationDelta;
}

export function tradeSourceLink(href: string): URL | null {
  try {
    const url = new URL(href, ORION_ORIGIN);
    return url.origin === ORION_ORIGIN ? url : null;
  } catch {
    return null;
  }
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
  return { ...row, operation_id: operation };
});
