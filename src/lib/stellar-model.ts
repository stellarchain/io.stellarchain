import { StrKey } from "@stellar/stellar-sdk/base";
import { EXPLORER_ROUTES as routes } from "./explorer-routes";
import { parseCanonicalLedgerSequence } from "./ledger-sequence";
import { formatStellarAmount } from "./stellar-amount";

export interface Ledger {
  id: string;
  paging_token: string;
  sequence: number;
  hash: string;
  closed_at: string;
  successful_transaction_count: number;
  failed_transaction_count: number;
  operation_count: number;
  /** All operations in the set, including failed transactions; not applied ops. */
  tx_set_operation_count?: number | null;
  max_tx_set_size?: number | null;
  base_fee_in_stroops: number;
  base_reserve_in_stroops?: number;
  protocol_version: number;
  /** The ledger header as base64 XDR. It names the validator that introduced the closed value. */
  header_xdr?: string | null;
}

export interface Transaction {
  id: string;
  paging_token: string;
  hash: string;
  ledger: number;
  successful: boolean;
  source_account: string;
  fee_charged: string;
  operation_count: number;
  created_at: string;
}

export type EntityKind =
  | "ledger"
  | "transaction"
  | "account"
  | "contract"
  | "operation"
  | "asset"
  | "pool"
  | "claimable";
export interface EntityRef {
  kind: EntityKind;
  id: string;
}
type MuxedContractRef = { kind: "muxed-contract"; id: string };
export type SearchReference = EntityRef | MuxedContractRef;

export function muxedContractRef(value: string): MuxedContractRef | null {
  return value.startsWith("W") && StrKey.isValidMuxedContract(value) ? { kind: "muxed-contract", id: value } : null;
}

export function decodeMuxedContract(value: string) {
  if (!muxedContractRef(value)) return null;
  const bytes = StrKey.decodeMuxedContract(value);
  const contractId = StrKey.encodeContract(bytes.subarray(0, 32));
  const id = new DataView(bytes.buffer, bytes.byteOffset + 32, 8).getBigUint64(0);
  return { contractId, muxedId: id.toString() };
}

const UINT64_MAX = BigInt("18446744073709551615");

export function uint64Decimal(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{1,20}$/.test(value)) return null;
  const id = BigInt(value);
  return id <= UINT64_MAX ? id.toString() : null;
}

export function decodeEntityId(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
const entityPaths: Record<EntityKind, string> = {
  ledger: routes.ledgers.href,
  transaction: routes.transactions.href,
  operation: routes.operations.href,
  account: routes.accounts.href,
  asset: routes.assets.href,
  contract: routes.contracts.href,
  pool: routes.liquidityPools.href,
  claimable: routes.claimableBalances.href,
};

export function entityHref(ref: SearchReference): string {
  const id = encodeURIComponent(ref.id);
  if (ref.kind === "muxed-contract") return `${routes.tools.href}?tool=address#q=${id}`;
  return `${entityPaths[ref.kind]}/${id}`;
}

export interface Statistic {
  timestamp: string;
  complete?: boolean;
  as_of?: string;
  [key: string]: unknown;
}

export interface Analytics {
  accounts: Statistic[];
  payments: Statistic[];
  contracts: Statistic[];
  errors: string[];
}

export function mergeRecords<T extends { id: string; paging_token: string }>(
  current: T[],
  incoming: T[],
  limit: number,
): T[] {
  if (!incoming.length && current.length <= limit) return current;
  const records = new Map(current.map(record => [record.id, { record, token: BigInt(record.paging_token) }]));
  const owners = new Map([...records].map(([id, entry]) => [entry.token, id]));
  let changed = false;
  for (const record of incoming) {
    if (typeof record.id !== "string" || typeof record.paging_token !== "string" || !/^\d+$/.test(record.paging_token)) continue;
    const token = BigInt(record.paging_token);
    const previous = records.get(record.id);
    const owner = owners.get(token);
    if ((previous && previous.token !== token) || (owner !== undefined && owner !== record.id)) continue;
    let next = previous?.record ?? record;
    if (previous) {
      for (const key of Object.keys(record) as (keyof T)[]) {
        if (key === "paging_token" || record[key] === undefined || Object.is(record[key], next[key])) continue;
        if (next === previous.record) next = { ...next };
        next[key] = record[key];
      }
      if (next === previous.record) continue;
    }
    records.set(record.id, { record: next, token });
    owners.set(token, record.id);
    changed = true;
  }
  if (!changed && current.length <= limit) return current;
  const next = [...records.values()]
    .sort((a, b) => a.token === b.token ? 0 : a.token > b.token ? -1 : 1)
    .slice(0, limit)
    .map(entry => entry.record);
  return next.length === current.length && next.every((record, index) => record === current[index]) ? current : next;
}

export function stroopsToXlm(value: string | number): string {
  const [whole, fixedFraction] = formatStellarAmount(BigInt(value)).split(".");
  const fraction = fixedFraction.replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

export function isPoolId(id: unknown): id is string {
  return typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
}

export function decodeLiquidityPoolStrKey(value: string): string | null {
  if (!StrKey.isValidLiquidityPool(value)) return null;
  return bytesToHex(StrKey.decodeLiquidityPool(value));
}

export function claimableBalanceHex(value: unknown): string | null {
  return typeof value === "string" && /^00000000[a-f\d]{64}$/i.test(value) ? value.toLowerCase() : null;
}

export function decodeClaimableBalanceStrKey(value: string): string | null {
  if (!StrKey.isValidClaimableBalance(value)) return null;
  const raw = StrKey.decodeClaimableBalance(value);
  return raw.length === 33 && raw[0] === 0
    ? "00000000" + bytesToHex(raw.subarray(1))
    : null;
}

/** A classic issued asset is identified by its exact code and checked issuer. */
export function issuedAssetId(code: unknown, issuer: unknown, type?: unknown): string | null {
  return isIssuedAssetCode(code, type) &&
    typeof issuer === "string" && StrKey.isValidEd25519PublicKey(issuer)
    ? `${code}:${issuer}` : null;
}

/** Parse exactly one classic code and issuer separator. */
export function parseIssuedAssetId(value: string): { code: string; issuer: string } | null {
  const [code, issuer, extra] = value.split(":", 3);
  return extra === undefined && issuedAssetId(code, issuer) ? { code, issuer } : null;
}

/** The exact issuer-qualified asset collection lookup shared by detail, logos and Watch. */
export function issuedAssetLookupPath(id: string): string | null {
  const asset = parseIssuedAssetId(id);
  if (!asset) return null;
  const query = new URLSearchParams({ asset_code: asset.code, asset_issuer: asset.issuer, limit: "1" });
  return `/assets?${query}`;
}

export type IssuedAssetRecord = Record<string, unknown> & {
  asset_code: string;
  asset_issuer: string;
  asset_type?: "credit_alphanum4" | "credit_alphanum12";
};

/** Verify the exact identity while retaining the source's optional observations. */
export function issuedAssetRecord(value: unknown): IssuedAssetRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>, type = record.asset_type;
  return (type === undefined || type === "credit_alphanum4" || type === "credit_alphanum12") &&
    issuedAssetId(record.asset_code, record.asset_issuer, type)
    ? record as IssuedAssetRecord : null;
}

/** A limit-one issued lookup proves either an exact record or a complete empty result. */
export function parseIssuedAssetLookup(body: unknown, id: string): IssuedAssetRecord | null {
  const page = body as { _embedded?: { records?: unknown }; has_more?: unknown } | null;
  const records = page?._embedded?.records;
  const invalid = () => new Error("The source did not return a verified record for this asset.");
  if (!Array.isArray(records) || records.length > 1 || (!records.length && page?.has_more === true))
    throw invalid();
  if (!records.length) return null;
  const record = issuedAssetRecord(records[0]);
  if (!record || `${record.asset_code}:${record.asset_issuer}` !== id) throw invalid();
  return record;
}

export function isCanonicalClassicAssetId(value: string): boolean {
  return value === "native" || parseIssuedAssetId(value) !== null;
}

export function isIssuedAssetCode(code: unknown, type?: unknown): code is string {
  // Decoded legacy alphanum12 fields can retain a shorter spelling.
  return typeof code === "string" && /^[A-Za-z0-9]{1,12}$/.test(code) && (type !== "credit_alphanum4" || code.length <= 4);
}

export const isPoolShareAsset = (asset: string) => /^pool:[a-f0-9]{64}$/.test(asset);

export function classifySearch(query: string): SearchReference | null {
  const value = query.trim().replace(/^#/, "");
  if (/^pool:[a-f\d]{64}$/i.test(value))
    return { kind: "pool", id: value.slice(5).toLowerCase() };
  const claimableHex = claimableBalanceHex(value);
  if (claimableHex) return { kind: "claimable", id: claimableHex };
  if (
    /^[1-9]\d{10,19}$/.test(value) &&
    BigInt(value) <= BigInt("18446744073709551615")
  )
    return { kind: "operation", id: value };
  if (parseCanonicalLedgerSequence(value) !== null)
    return { kind: "ledger", id: value };
  if (/^[a-f\d]{64}$/i.test(value))
    return { kind: "transaction", id: value.toLowerCase() };
  if (/^\d+$/.test(value)) return null;
  if (StrKey.isValidEd25519PublicKey(value))
    return { kind: "account", id: value };
  if (StrKey.isValidContract(value)) return { kind: "contract", id: value };
  const muxedContract = muxedContractRef(value);
  if (muxedContract) return muxedContract;
  const poolId = decodeLiquidityPoolStrKey(value);
  if (poolId) return { kind: "pool", id: poolId };
  const claimableId = decodeClaimableBalanceStrKey(value);
  if (claimableId) return { kind: "claimable", id: claimableId };
  if (/^[a-z\d]{1,12}$/i.test(value)) return { kind: "asset", id: value };
  return parseIssuedAssetId(value) ? { kind: "asset", id: value } : null;
}

const ACRONYMS = new Set(["id", "ttl", "xdr", "url", "lp", "sac"]);

/** A label for a raw record field: `asset_type`, `hostFunction` and `balance_id` read "Asset type", "Host function" and "Balance ID". */
export function fieldLabel(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((word) => (ACRONYMS.has(word.toLowerCase()) ? word.toUpperCase() : word.toLowerCase()));
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shorten(value: string, count = 6): string {
  return value.length > count * 2 + 3
    ? `${value.slice(0, count)}…${value.slice(-count)}`
    : value;
}

const DAY = 86400;
/** A Gregorian year's mean length, so months and years never drift across leap years. */
const YEAR = 365.2425 * DAY;

/** An age in one short unit: "12s ago", "5h ago", "40d ago", "3mo ago", "4y ago". */
export function relativeTime(timestamp: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(timestamp)) / 1000));
  if (seconds < 1) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < DAY) return `${Math.floor(seconds / 3600)}h ago`;
  // Days until two months: "45d" is exact enough and short; beyond that a count of days stops being readable.
  if (seconds < 60 * DAY) return `${Math.floor(seconds / DAY)}d ago`;
  if (seconds < YEAR) return `${Math.floor(seconds / (YEAR / 12))}mo ago`;
  return `${Math.floor(seconds / YEAR)}y ago`;
}

/** An exact time, written the same way everywhere: "18 Nov 2026, 14:30:47 UTC". */
export function utcDateTime(timestamp: string | number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return (
    date.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

export const number = (value: number) =>
  new Intl.NumberFormat("en-US").format(value);
/** A count with its noun in the right number: "1 transaction", "2,048 transactions". */
export const counted = (value: number, one: string, many = one + "s") =>
  `${number(value)} ${value === 1 ? one : many}`;
export const compact = (value: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
