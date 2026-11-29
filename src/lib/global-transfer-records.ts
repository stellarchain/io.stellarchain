import { z } from "zod";
import { effectIdentity } from "./effects";
import type { Collection } from "./explorer-discovery";
import { transactionMovements, type EvidenceOperation } from "./transaction-evidence";

export type GlobalTransferFeed = "payments" | "effects";

// Orion's Horizon-compatible operation cursors are signed TOIDs (SEP-35).
const MAX_TOID = BigInt("9223372036854775807");
function paymentCursor(value: string) {
  if (!/^[1-9]\d{0,18}$/.test(value)) return null;
  const id = BigInt(value);
  return id <= MAX_TOID && id >> BigInt(32) > BigInt(0) && (id & BigInt(4095)) !== BigInt(0) ? value : null;
}

export function globalTransferPath(feed: GlobalTransferFeed, cursor: string | null) {
  const params = new URLSearchParams({ limit: "50", order: "desc" });
  if (cursor !== null) {
    const exact = feed === "payments" ? paymentCursor(cursor) : effectIdentity(cursor)?.cursor;
    if (!exact) return null;
    params.set("cursor", exact);
  }
  return `/${feed}?${params}`;
}

export type GlobalPage<T> = Collection<T> & { has_more?: boolean; coverage?: unknown };

/** Only advance over the source's strictly ordered, exact continuation. */
export function validateGlobalTransferPage<T extends GlobalPage<{ paging_token: string }>>(page: T, path: string, feed: GlobalTransferFeed): T {
  const key = (cursor: string) => feed === "payments" ? paymentCursor(cursor)?.padStart(19, "0") : effectIdentity(cursor)?.id;
  const url = new URL(path, "https://explorer.invalid");
  const cursor = url.searchParams.get("cursor");
  let previous = cursor === null ? undefined : key(cursor);
  const rows = page._embedded.records;
  const next = page._links?.next?.href;
  const invalid = () => Error(`Orion returned an inconsistent ${feed} page. Please try again.`);
  if ((cursor !== null && !previous) || rows.length > Number(url.searchParams.get("limit")) || (!rows.length && page.has_more === true)) throw invalid();
  for (const row of rows) {
    const current = key(row.paging_token);
    if (!current || previous !== undefined && current >= previous) throw invalid();
    previous = current;
  }
  if (rows.length && next && page.has_more !== false) {
    try {
      if (new URL(next, url).searchParams.get("cursor") !== rows.at(-1)?.paging_token) throw invalid();
    } catch { throw invalid(); }
  }
  return page;
}

const decimal = z.string().regex(/^\d+(?:\.\d+)?$/);
const assetFields = { asset_type: z.string().optional(), asset_code: z.string().optional(), asset_issuer: z.string().optional() };
const paymentSchema = z.looseObject({
  id: z.string(), paging_token: z.string(), type: z.string().regex(/^[a-z][a-z0-9_]{0,95}$/),
  source_account: z.string().regex(/^[GMCW][A-Z2-7]{55,68}$/), transaction_hash: z.string().regex(/^[a-f0-9]{64}$/),
  created_at: z.string().datetime({ offset: true }), transaction_successful: z.boolean().optional(),
  from: z.string().optional(), to: z.string().optional(), account: z.string().optional(),
  amount: decimal.optional(), starting_balance: decimal.optional(), source_amount: decimal.optional(), send_amount: decimal.optional(),
  ...assetFields,
  source_asset_type: z.string().optional(), source_asset_code: z.string().optional(), source_asset_issuer: z.string().optional(),
  asset_balance_changes: z.array(z.looseObject({ type: z.string(), from: z.string().optional(), to: z.string().optional(), amount: decimal.optional(), ...assetFields })).nullish(),
});
type PaymentRecord = EvidenceOperation & { paging_token: string; created_at: string };
export type PaymentPage = GlobalPage<PaymentRecord>;
const paymentPageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(paymentSchema).max(50) }),
  _links: z.looseObject({ next: z.object({ href: z.string() }).optional() }).optional(),
  has_more: z.boolean().optional(),
});
export function parseGlobalPaymentPage(raw: unknown, path: string): PaymentPage {
  const parsed = paymentPageSchema.safeParse(raw);
  if (!parsed.success || parsed.data._embedded.records.some(row => row.id !== row.paging_token)) throw Error("Orion returned invalid payments. Please try again.");
  return validateGlobalTransferPage(parsed.data as PaymentPage, path, "payments");
}

export const PAYMENT_KINDS = [["all", "All payment records"], ["payment", "Direct payments"], ["path", "Path payments"], ["account", "Account funding and merges"], ["soroban", "Soroban records"]] as const;

export function matchGlobalPayment(row: PaymentRecord, query: string, kind: string) {
  if (kind === "payment" && row.type !== "payment") return false;
  if (kind === "path" && !["path_payment_strict_send", "path_payment_strict_receive"].includes(row.type)) return false;
  if (kind === "account" && !["create_account", "account_merge"].includes(row.type)) return false;
  if (kind === "soroban" && row.type !== "invoke_host_function") return false;
  const text = query.trim().toLowerCase();
  if (!text) return true;
  const moves = transactionMovements({ successful: row.transaction_successful }, [row]);
  return [row.id, row.type, row.transaction_hash, row.source_account, row.from, row.to, row.account, row.into, row.asset_code, row.asset_issuer, row.source_asset_code, row.source_asset_issuer,
    row.asset_type === "native" || row.source_asset_type === "native" ? "XLM" : null,
    ...moves.flatMap(move => [move.from, move.to, move.asset]),
  ].some(value => typeof value === "string" && value.toLowerCase().includes(text));
}
