import type { ContractFunction } from "./contract-detail";

/**
 * The SEP-41 token interface: each function and the number of arguments it
 * takes. Argument types are not compared: `transfer` takes an `Address` or a
 * `MuxedAddress` depending on the protocol the contract was built for.
 */
const SEP41: Readonly<Record<string, number>> = {
  allowance: 2,
  approve: 4,
  balance: 1,
  transfer: 3,
  transfer_from: 4,
  burn: 2,
  burn_from: 3,
  decimals: 0,
  name: 0,
  symbol: 0,
};
export const SEP41_FUNCTIONS = Object.keys(SEP41);

export interface TokenInterface {
  /** SEP-41 functions the contract exposes with the expected number of arguments. */
  matched: string[];
  missing: string[];
  /** Every SEP-41 function is exposed. */
  complete: boolean;
}

/**
 * Which SEP-41 functions an interface exposes. A matching interface says what a
 * contract offers to callers; it does not prove how the contract behaves.
 */
export function tokenInterface(functions: readonly ContractFunction[] | null | undefined): TokenInterface {
  const exposed = new Map<string, number>();
  for (const fn of Array.isArray(functions) ? functions : []) {
    if (typeof fn?.name === "string") exposed.set(fn.name, Array.isArray(fn.args) ? fn.args.length : 0);
  }
  const matched = SEP41_FUNCTIONS.filter((name) => exposed.get(name) === SEP41[name]);
  return { matched, missing: SEP41_FUNCTIONS.filter((name) => !matched.includes(name)), complete: matched.length === SEP41_FUNCTIONS.length };
}

export interface ContractToken {
  /** `sac` for a Stellar Asset Contract; otherwise what the source reports. */
  standard: string | null;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  /** Exact decimal string, when the source provides it. */
  totalSupply: string | null;
  holders: number | null;
  asOfLedger: number | null;
  /** The classic asset a Stellar Asset Contract wraps. */
  asset: { code: string; issuer: string | null } | null;
}

// Names and symbols are written by the contract: plain text, bounded, no control characters.
const text = (value: unknown, max: number) => {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, "").trim();
  return clean ? clean.slice(0, max) : null;
};
const count = (value: unknown, max = Number.MAX_SAFE_INTEGER) => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null);

/** The token record Orion returns with a contract, read field by field. Null when there is none. */
export function contractToken(value: unknown): ContractToken | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const code = typeof record.asset_code === "string" && /^[A-Za-z0-9]{1,12}$/.test(record.asset_code) ? record.asset_code : null;
  const issuer = typeof record.asset_issuer === "string" && /^G[A-Z2-7]{55}$/.test(record.asset_issuer) ? record.asset_issuer : null;
  const native = record.asset_type === "native";
  const token: ContractToken = {
    standard: text(record.standard, 24)?.toLowerCase() ?? null,
    name: text(record.name, 64),
    symbol: text(record.symbol, 32),
    decimals: count(record.decimals, 38),
    totalSupply: typeof record.total_supply === "string" && /^\d{1,60}(\.\d{1,38})?$/.test(record.total_supply) ? record.total_supply : null,
    holders: count(record.holders),
    asOfLedger: count(record.as_of_ledger) || null,
    asset: native ? { code: "XLM", issuer: null } : code && issuer ? { code, issuer } : null,
  };
  return token.standard || token.name || token.symbol || token.decimals !== null || token.asset ? token : null;
}

/** Route of the classic asset a Stellar Asset Contract wraps. */
export const tokenAssetHref = (asset: { code: string; issuer: string | null }) => "/assets/" + (asset.issuer ? encodeURIComponent(asset.code + ":" + asset.issuer) : "XLM");

/** How a contract presents as a token, if it does: from the source's token record, else from its interface. */
export function tokenIdentity(contract: { token?: unknown; functions?: readonly ContractFunction[] | null; executable_type?: string }): { token: ContractToken | null; interface: TokenInterface; kind: "sac" | "sep41" } | null {
  const token = contractToken(contract.token),
    exposed = tokenInterface(contract.functions);
  const sac = contract.executable_type === "stellar_asset" || token?.standard === "sac";
  if (!sac && !token && !exposed.complete) return null;
  return { token, interface: exposed, kind: sac ? "sac" : "sep41" };
}
