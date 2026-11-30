import { xdr } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import type { Collection } from "./explorer-discovery";
import { effectIdentity, operationDetailId, operationParentToken, parseOperationToid, parseTransactionToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { classifyClassicPoolReserves } from "./pool-reserves";
import { parseUnsignedStellarAmount } from "./stellar-amount";
import { decodeMuxedContract, isIssuedAssetCode, isPoolId, isPoolShareAsset, issuedAssetId, parseIssuedAssetId } from "./stellar-model";
import type { BalanceEffect } from "./transaction-evidence";
import { isTransactionHash, transactionHashes, type TransactionIdentity } from "./transaction-identity";

export function effectPath(id: string) {
  const identity = effectIdentity(id);
  if (!identity) throw Error("Invalid effect identifier.");
  return `/operations/${identity.operation}/effects?cursor=${identity.operation}-${BigInt(identity.index) - BigInt("1")}&limit=1&order=asc`;
}
const schema = z.looseObject({
  id: z.string(), paging_token: z.string(), type: z.string().regex(/^[a-z][a-z0-9_]{0,95}$/),
  account: z.string().optional(), created_at: z.string().datetime({ offset: true }),
  _links: z.looseObject({ operation: z.object({ href: z.string() }).optional() }).optional(),
});
const effectContinuation = z.boolean().nullish();
const effectPageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(z.unknown()).max(200) }),
  coverage: z.looseObject({ complete: z.boolean().optional() }).optional(),
  has_more: effectContinuation,
});
export interface EffectRecord extends BalanceEffect { paging_token: string; created_at: string }
export type EffectPage = Collection<EffectRecord> & { coverage?: { complete?: boolean; [key: string]: unknown } };
export function parseEffectRecord(raw: unknown): EffectRecord {
  const result = schema.safeParse(raw);
  if (!result.success) throw Error("Orion returned an invalid effect record.");
  const row = result.data, identity = effectIdentity(row.id);
  if (!identity || row.id !== identity.id || row.paging_token !== identity.cursor) throw Error("Orion returned an inconsistent effect identifier.");
  if (row._links?.operation) {
    try {
      const url = new URL(row._links.operation.href);
      if (url.pathname !== `/operations/${identity.operation}`) throw Error();
    } catch { throw Error("Orion returned an inconsistent effect operation."); }
  }
  return row;
}
export function parseEffectPage(raw: unknown, path: string): EffectPage {
  const source = effectPageSchema.safeParse(raw);
  if (!source.success) throw Error("Orion returned invalid effects. Please try again.");
  const rows = source.data._embedded.records.map(parseEffectRecord), seen = new Set<string>();
  const scope = path.match(/^\/(operations|ledgers)\/(\d+)\/effects(?:\?|$)/);
  for (const row of rows) {
    const identity = effectIdentity(row.id)!;
    if (seen.has(row.id) || scope && (scope[1] === "operations" ? identity.operation !== scope[2] : String(identity.ledger) !== scope[2])) throw Error("Orion returned effects outside the requested scope.");
    seen.add(row.id);
  }
  return { ...source.data, _embedded: { ...source.data._embedded, records: rows } } as EffectPage;
}

type TransactionEffectPage = Collection<BalanceEffect> & {
  coverage?: Record<string, unknown> | null;
  has_more?: boolean | null;
  unverifiedMembership: boolean;
};
type TransactionEffectParent = TransactionIdentity & {
  ledger: number;
  operation_count: number;
  paging_token?: unknown;
};
const transactionEffectKey = (id: string) => effectIdentity(id)?.id ?? id;
const TRANSACTION_EFFECT_LIMIT = 200;
export const transactionEffectsPath = (hash: string) => `/transactions/${hash}/effects?limit=${TRANSACTION_EFFECT_LIMIT}&order=asc`;

export function isTransactionEffectsRequest(url: URL) {
  const [, collection, hash, effects, extra] = url.pathname.split("/");
  const params = url.searchParams, cursor = params.get("cursor");
  return collection === "transactions" && isTransactionHash(hash) && effects === "effects" &&
    extra === undefined && params.get("limit") === String(TRANSACTION_EFFECT_LIMIT) &&
    params.get("order") === "asc" && params.size === (cursor === null ? 2 : 3) && cursor !== "";
}

function linkedEffectOperation(link: unknown) {
  const href = object(link).href;
  if (typeof href !== "string") return null;
  try {
    const url = new URL(href, ORION_ORIGIN);
    const id = operationDetailId(/^\/operations\/([^/]+)$/.exec(url.pathname)?.[1]);
    return id ? { id, orion: url.origin === ORION_ORIGIN } : null;
  } catch {
    return null;
  }
}

/** Keep inspectable legacy rows, but require independent lineage for a net total. */
export function parseTransactionEffectPage(
  raw: unknown,
  parent: TransactionEffectParent,
  operations: readonly { id: string }[] = [],
): TransactionEffectPage {
  const page = raw as TransactionEffectPage | null;
  if (!Array.isArray(page?._embedded?.records) || !effectContinuation.safeParse(page.has_more).success ||
    page._embedded.records.length > TRANSACTION_EFFECT_LIMIT ||
    (!page._embedded.records.length && page.has_more === true) ||
    page._embedded.records.some(row => !row || typeof row.id !== "string" || !row.id || typeof row.type !== "string" || !row.type))
    throw Error("The source returned invalid transaction effects. Please try again.");

  const invalidScope = () => Error("The source returned effects outside this transaction. Please try again.");
  const parentToken = parseTransactionToid(parent.paging_token)?.id ?? null;
  const hashes = new Set(transactionHashes(parent).map(hash => hash.toLowerCase()));
  const admitted = new Set(operations.map(row => operationDetailId(row.id)).filter(id => id !== null));
  const seen = new Set<string>();
  let unverifiedMembership = false;
  for (const row of page._embedded.records) {
    const identity = effectIdentity(row.id);
    const key = identity?.id ?? row.id;
    if (seen.has(key) || (identity && row.paging_token != null && row.paging_token !== identity.cursor))
      throw invalidScope();
    seen.add(key);

    const reportedHash = row.transaction_hash;
    if (reportedHash != null && (!isTransactionHash(reportedHash) || !hashes.has(reportedHash.toLowerCase())))
      throw invalidScope();
    const reported = operationDetailId(row.operation_id);
    const link = object(row._links).operation;
    const linked = linkedEffectOperation(link);
    const operation = identity?.operation ?? reported ?? (linked?.orion ? linked.id : null);
    if ((row.operation_id != null && (!reported || reported !== operation)) ||
        (link != null && (!linked || (operation !== null && linked.id !== operation)))) throw invalidScope();

    const toid = operation && parseOperationToid(operation);
    const effectParent = toid && operationParentToken(toid);
    if (toid && effectParent &&
        (toid.ledger !== parent.ledger || toid.position > parent.operation_count ||
          (parentToken !== null && effectParent !== parentToken)))
      throw invalidScope();
    const knownOperation = operation !== null && admitted.has(operation);
    if (operation && !knownOperation && admitted.size === parent.operation_count) throw invalidScope();
    const knownParent = parentToken !== null && effectParent === parentToken;
    if (!knownParent && !knownOperation && reportedHash == null) unverifiedMembership = true;
  }
  return { ...page, unverifiedMembership };
}

export function validateTransactionEffectContinuation(current: TransactionEffectPage, next: TransactionEffectPage) {
  const ids = new Set(current._embedded.records.map(row => transactionEffectKey(row.id)));
  if (next._embedded.records.some(row => ids.has(transactionEffectKey(row.id))))
    throw Error("The source repeated effects from this transaction. Please try again.");
}

export async function loadEffect(id: string, read: (path: string) => Promise<unknown>) {
  const identity = effectIdentity(id);
  if (!identity) throw Error("Invalid effect identifier.");
  const path = effectPath(id), page = parseEffectPage(await read(path), path);
  if (page._embedded.records.length !== 1 || page._embedded.records[0].id !== identity.id) throw Error("The requested effect is unavailable in Orion’s history.");
  return page._embedded.records[0];
}

export const EFFECT_GROUPS = [["all", "All effects"], ["balances", "Balances"], ["trading", "Trading"], ["trustlines", "Trustlines"], ["accounts", "Accounts & signers"], ["sponsorship", "Sponsorship"], ["pools", "Liquidity pools"], ["claimable", "Claimable balances"], ["other", "Other effects"]] as const;
export function effectGroup(type: string) {
  if (type.includes("sponsorship")) return "sponsorship";
  if (type.startsWith("liquidity_pool_")) return "pools";
  if (type.startsWith("claimable_balance_")) return "claimable";
  if (/^(account|contract)_(credited|debited)$/.test(type)) return "balances";
  if (type === "trade" || type.startsWith("offer_")) return "trading";
  if (type.startsWith("trustline_")) return "trustlines";
  if (type.startsWith("account_") || type.startsWith("signer_")) return "accounts";
  return "other";
}
export function effectTitle(type: string) {
  const text = type.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
/** Compact row labels; full source types remain in the detail and title. */
export function effectLabel(type: string) {
  const labels: Record<string, string> = { account_credited: "Credit", account_debited: "Debit", contract_credited: "Contract credit", contract_debited: "Contract debit", liquidity_pool_trade: "Pool trade", liquidity_pool_deposited: "Pool deposit", liquidity_pool_withdrew: "Pool withdrawal", account_thresholds_updated: "Thresholds updated", signer_created: "Signer added", signer_removed: "Signer removed", signer_updated: "Signer updated" };
  if (labels[type]) return labels[type];
  if (type.endsWith("_sponsorship_created")) return effectTitle(type.replace("_sponsorship_created", "_sponsored"));
  return effectTitle(type);
}
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const decimal = (value: unknown): value is string => typeof value === "string" && /^\d+(\.\d+)?$/.test(value);
const text = (value: unknown) => typeof value === "string" ? value : typeof value === "number" && Number.isSafeInteger(value) ? String(value) : null;
const recorded = (value: unknown) => value !== undefined && value !== null && value !== "";
const poolShareId = (id: unknown) => isPoolId(id) ? "pool:" + id : null;
const reportsPoolShares = (type: unknown, asset: unknown) => type === "liquidity_pool_shares" || (typeof asset === "string" && isPoolShareAsset(asset));
function legacyEffectAsset(value: unknown) {
  if (value === "native" || value === "XLM") return "native";
  if (typeof value !== "string") return null;
  if (isPoolShareAsset(value)) return value;
  return parseIssuedAssetId(value) ? value : null;
}
function effectAssetWitness(source: Record<string, unknown>, prefix: string) {
  const value = source[`${prefix}asset`];
  const type = source[`${prefix}asset_type`], code = source[`${prefix}asset_code`], issuer = source[`${prefix}asset_issuer`];
  const pool = source[`${prefix}liquidity_pool_id`];
  const typed = type === "native" ? "native" : type === "liquidity_pool_shares" ? poolShareId(pool) : issuedAssetId(code, issuer);
  return { type, code, issuer, pool, typed, legacy: legacyEffectAsset(value), hasLegacy: recorded(value) };
}
function agreesWithEffectAsset(witness: ReturnType<typeof effectAssetWitness>, asset: string) {
  if ((witness.typed && witness.typed !== asset) || (witness.hasLegacy && witness.legacy !== asset)) return false;
  const native = asset === "native", share = isPoolShareAsset(asset);
  if (reportsPoolShares(witness.type, witness.legacy) && (!share || (recorded(witness.pool) && poolShareId(witness.pool) !== asset))) return false;
  const [code, issuer] = share ? [] : native ? ["XLM"] : asset.split(":");
  if ((witness.type === "credit_alphanum4" || witness.type === "credit_alphanum12") && (native || !isIssuedAssetCode(code, witness.type))) return false;
  return (!recorded(witness.code) || witness.code === code) && (!recorded(witness.issuer) || witness.issuer === issuer);
}
export function effectAsset(source: Record<string, unknown>, prefix = "", nested?: Record<string, unknown>) {
  const flat = effectAssetWitness(source, prefix), inner = nested && effectAssetWitness(nested, "");
  const asset = flat.typed ?? flat.legacy ?? inner?.typed ?? inner?.legacy;
  // Missing fields can be filled by the other representation. A conflict cannot.
  return asset && agreesWithEffectAsset(flat, asset) && (!inner || agreesWithEffectAsset(inner, asset)) ? asset : null;
}
export type EffectPart = { kind: "text"; value: string } | { kind: "amount"; value: string; asset: string | null; sign?: "+" | "−" } | { kind: "address" | "pool"; value: string };
export function effectPresentation(row: EffectRecord): EffectPart[] {
  const amount = (value: unknown, asset: string | null, sign?: "+" | "−"): EffectPart => decimal(value) ? { kind: "amount", value, asset, sign } : { kind: "text", value: "Amount unavailable" };
  if (/^(account|contract)_(credited|debited)$/.test(row.type)) return [amount(row.amount, effectAsset(row), row.type.endsWith("credited") ? "+" : "−")];
  if (row.type === "trade" || row.type === "liquidity_pool_trade") {
    const sold = object(row.sold), bought = object(row.bought);
    const parts: EffectPart[] = [{ kind: "text", value: "Sold" }, amount(row.sold_amount ?? sold.amount, effectAsset(row, "sold_", sold)), { kind: "text", value: "→" }, { kind: "text", value: "Bought" }, amount(row.bought_amount ?? bought.amount, effectAsset(row, "bought_", bought))];
    const pool = object(row.liquidity_pool).id;
    if (isPoolId(pool)) parts.push({ kind: "pool", value: pool });
    return parts;
  }
  if (row.type === "account_created") return [{ kind: "text", value: "Starting balance" }, amount(row.starting_balance, "native")];
  if (row.type.startsWith("trustline_") && decimal(row.limit)) return [{ kind: "text", value: "Limit" }, amount(row.limit, effectAsset(row))];
  if (row.type.includes("sponsorship")) {
    const sponsor = text(row.sponsor) ?? text(row.new_sponsor) ?? text(row.former_sponsor);
    if (sponsor) return [{ kind: "text", value: row.sponsor ? "Sponsor" : row.new_sponsor ? "New sponsor" : "Former sponsor" }, { kind: "address", value: sponsor }];
  }
  if (row.type.startsWith("signer_")) {
    const signer = text(row.public_key) || text(row.key);
    if (signer) return [{ kind: "address", value: signer }, { kind: "text", value: `Weight ${text(row.weight) ?? "unavailable"}` }];
  }
  if (row.type === "account_thresholds_updated") return [{ kind: "text", value: `Thresholds ${text(row.low_threshold) ?? "—"} / ${text(row.med_threshold) ?? "—"} / ${text(row.high_threshold) ?? "—"}` }];
  if (row.type === "account_home_domain_updated") return [{ kind: "text", value: text(row.home_domain) || "Home domain cleared" }];
  if (row.type === "sequence_bumped") return [{ kind: "text", value: `Sequence ${text(row.new_seq) ?? "unavailable"}` }];
  if (row.type.startsWith("claimable_balance_") && decimal(row.amount)) return [amount(row.amount, effectAsset(row))];
  if (row.type.startsWith("data_") && typeof row.name === "string") return [{ kind: "text", value: row.name }];
  const pool = object(row.liquidity_pool).id ?? (reportsPoolShares(row.asset_type, row.asset) ? undefined : row.liquidity_pool_id);
  if (isPoolId(pool)) return [{ kind: "pool", value: pool }];
  const asset = effectAsset(row);
  return asset ? [{ kind: "amount", value: "", asset }] : [{ kind: "text", value: "View recorded fields" }];
}
export function matchesEffect(row: EffectRecord, query: string, group: string) {
  return (group === "all" || effectGroup(row.type) === group) && (!query.trim() || JSON.stringify(row).toLowerCase().includes(query.trim().toLowerCase()) || effectTitle(row.type).toLowerCase().includes(query.trim().toLowerCase()));
}
export interface EffectPoolField {
  id: string;
  reserves: { asset: string | null; amount: string | null }[];
}

function readEffectPoolField(value: unknown): EffectPoolField | undefined {
  const source = object(value);
  const { id, reserves } = source;
  if (!isPoolId(id)) return undefined;
  if (!Array.isArray(reserves) || reserves.length !== 2) return { id, reserves: [] };
  const recordedReserves = reserves.map((value: unknown) => {
    const reserve = object(value);
    const { amount } = reserve;
    const units = parseUnsignedStellarAmount(amount);
    return {
      asset: effectAsset(reserve),
      amount: typeof amount === "string" && units !== null && units <= xdr.Int64.MAX_VALUE ? amount : null,
    };
  });
  return {
    id,
    reserves: classifyClassicPoolReserves(id, { ...source, reserves: recordedReserves }) === "matched" ? recordedReserves : [],
  };
}

interface EffectField { key: string; label: string; value: unknown; asset?: string | null; pool?: EffectPoolField; recordedOnly?: boolean }
export function effectFields(row: EffectRecord): EffectField[] {
  const asset = effectAsset(row), omit = new Set(["_links", "id", "paging_token", "type", "type_i", "created_at", "account"]);
  if (asset) for (const key of ["asset", "asset_type", "asset_code", "asset_issuer"]) omit.add(key);
  if (asset && isPoolShareAsset(asset)) omit.add("liquidity_pool_id");
  const muxed = row.type === "contract_credited" && typeof row.contract_muxed === "string"
    ? decodeMuxedContract(row.contract_muxed) : null;
  // Keep incomplete or contradictory identities in the source JSON only.
  omit.add("contract_muxed");
  omit.add("contract_muxed_id");
  const fields: EffectField[] = [
    ...(asset ? [{ key: "asset", label: "Asset", value: asset, asset }] : []),
    ...Object.entries(row)
      .filter(([key, value]) => !omit.has(key) && value !== null && value !== undefined)
      .map(([key, value]) => ({
        key, label: ({ asset: "Reported asset", med_threshold: "Medium threshold", offer_id: "Offer ID", new_seq: "New sequence", balance_id: "Claimable balance", public_key: "Signer", liquidity_pool_id: "Liquidity pool ID" } as Record<string, string>)[key] ?? effectTitle(key), value,
        ...(key === "sold" || key === "bought" ? { asset: effectAsset(row, `${key}_`, object(value)) } : {}),
        ...(key === "liquidity_pool" ? { pool: readEffectPoolField(value) } : {}),
        ...(/(?:^|_)asset(?:_type|_code|_issuer)?$/.test(key) || (key === "liquidity_pool_id" && reportsPoolShares(row.asset_type, row.asset)) ? { recordedOnly: true } : {}),
      })),
  ];
  if (muxed && muxed.contractId === row.contract && muxed.muxedId === row.contract_muxed_id) {
    fields.push({ key: "contract_muxed", label: "Muxed contract destination", value: row.contract_muxed });
    fields.push({ key: "contract_muxed_id", label: "Muxed destination ID", value: muxed.muxedId });
  }
  return fields;
}
