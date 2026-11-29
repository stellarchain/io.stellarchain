import { StrKey } from "@stellar/stellar-sdk/base";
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

export function parseAccountDetail(value: unknown, owner: string): AccountRecord {
  if (!isAccountDetailRecord(value, owner)) {
    throw Error("The source did not return a valid record for this account. Please try again.");
  }
  return value;
}
