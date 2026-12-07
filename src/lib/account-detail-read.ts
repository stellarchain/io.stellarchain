import { StrKey } from "./strkey";
import type { AccountRecord } from "./entity-breakdown";

/** A muxed address names a virtual subaccount of the underlying ledger account. */
export function accountDetailOwner(address: string): string | null {
  if (StrKey.isValidEd25519PublicKey(address)) return address;
  if (!StrKey.isValidMed25519PublicKey(address)) return null;
  return StrKey.encodeEd25519PublicKey(StrKey.decodeMed25519PublicKey(address).subarray(0, 32));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function hasAccountIdentity(value: unknown, owner: string): value is Record<string, unknown> {
  return isObject(value) && value.account_id === owner &&
    (value.id === undefined || value.id === owner) &&
    (value.paging_token === undefined || value.paging_token === owner);
}

function optionalText(value: unknown) {
  return value == null || typeof value === "string";
}

/** Exact account facts needed by the detail board and its configuration section. */
export function isAccountDetailRecord(value: unknown, owner: string): value is AccountRecord & Record<string, unknown> {
  return hasAccountIdentity(value, owner) &&
    typeof value.sequence === "string" &&
    typeof value.subentry_count === "number" &&
    typeof value.last_modified_ledger === "number" &&
    optionalText(value.home_domain) && optionalText(value.last_modified_time) && optionalText(value.sequence_time) &&
    (value.num_sponsoring == null || typeof value.num_sponsoring === "number") &&
    (value.num_sponsored == null || typeof value.num_sponsored === "number") &&
    (value.data == null || isObject(value.data) && Object.values(value.data).every(entry => typeof entry === "string")) &&
    (value.flags == null || isObject(value.flags) && Object.values(value.flags).every(flag => typeof flag === "boolean")) &&
    isObject(value.thresholds) && Object.values(value.thresholds).every(weight => typeof weight === "number") &&
    Array.isArray(value.balances) && value.balances.every(balance =>
      isObject(balance) && typeof balance.asset_type === "string" && typeof balance.balance === "string" &&
      optionalText(balance.asset_code) && optionalText(balance.asset_issuer) && optionalText(balance.liquidity_pool_id) &&
      optionalText(balance.limit) && optionalText(balance.buying_liabilities) && optionalText(balance.selling_liabilities) &&
      (balance.is_authorized == null || typeof balance.is_authorized === "boolean")) &&
    Array.isArray(value.signers) && value.signers.every(signer =>
      isObject(signer) && typeof signer.key === "string" && typeof signer.weight === "number" && typeof signer.type === "string");
}

/** A flag the response did not carry is unreported: it is not known to be off. */
export type AccountFlagState = "on" | "off" | "unreported";
export function accountFlagState(flags: Record<string, boolean | undefined> | null | undefined, key: string): AccountFlagState {
  const value = flags && Object.hasOwn(flags, key) ? flags[key] : undefined;
  return value === true ? "on" : value === false ? "off" : "unreported";
}

/** "2 sponsoring · 1 sponsored", with a dash for a count the response did not carry. */
export function accountSponsorshipLabel(sponsoring?: number | null, sponsored?: number | null): string {
  if (sponsoring == null && sponsored == null) return "Not reported";
  const count = (value?: number | null) => (value == null ? "—" : value.toLocaleString("en-US"));
  return `${count(sponsoring)} sponsoring · ${count(sponsored)} sponsored`;
}

/** A signing threshold as reported, or null when the response did not carry it: an absent threshold is not zero. */
export function accountThreshold(thresholds: Record<string, number> | null | undefined, key: string): number | null {
  const value: unknown = thresholds && Object.hasOwn(thresholds, key) ? thresholds[key] : undefined;
  return typeof value === "number" ? value : null;
}

/**
 * What the newest operation that names an address proves about an account the
 * network no longer returns. Nothing here says the address was never funded:
 * an empty page is all that a never-funded address and one whose history
 * Orion does not hold have in common.
 */
export type MissingAccountEvidence =
  /** The newest operation is this account's own merge. */
  | { kind: "merged"; into: string; at: string; transaction: string }
  /** An operation names the address, but it is not this account's merge. */
  | { kind: "named"; at: string; transaction: string }
  /** The read returned no operation. */
  | { kind: "unrecorded" };

/** Read `/accounts/{id}/operations?order=desc&limit=1` for an address whose account read was a 404. */
export function readMissingAccountEvidence(page: unknown, owner: string): MissingAccountEvidence {
  const records = isObject(page) && isObject(page._embedded) ? page._embedded.records : undefined;
  const invalid = () => Error("The source did not return a valid operations page for this address. Please try again.");
  if (!Array.isArray(records)) throw invalid();
  const op: unknown = records[0];
  if (op === undefined) return { kind: "unrecorded" };
  if (!isObject(op) || typeof op.type !== "string" || typeof op.created_at !== "string" ||
    !Number.isFinite(Date.parse(op.created_at)) || typeof op.transaction_hash !== "string" || !op.transaction_hash) throw invalid();
  const seen = { at: op.created_at, transaction: op.transaction_hash };
  // A merge in a failed transaction moved nothing.
  const merged = op.type === "account_merge" && op.account === owner && op.transaction_successful !== false &&
    typeof op.into === "string" && (StrKey.isValidEd25519PublicKey(op.into) || StrKey.isValidMed25519PublicKey(op.into));
  return merged ? { kind: "merged", into: op.into as string, ...seen } : { kind: "named", ...seen };
}

export function parseAccountDetail(value: unknown, owner: string): AccountRecord {
  if (!isAccountDetailRecord(value, owner)) {
    throw Error("The source did not return a valid record for this account. Please try again.");
  }
  return value;
}
