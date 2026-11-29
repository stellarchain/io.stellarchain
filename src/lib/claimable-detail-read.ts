import { StrKey } from "@stellar/stellar-sdk/base";
import type { Claimable } from "./explorer-discovery";
import { ledgerDetailSequence } from "./ledger-detail-read";
import { recordedChainTime } from "./recorded-chain-time";
import { parseUnsignedStellarAmount } from "./stellar-amount";
import { claimableBalanceHex, isCanonicalClassicAssetId } from "./stellar-model";

const MAX_CLAIMABLE_AMOUNT = BigInt("9223372036854775807");
const MAX_CLAIMANTS = 10;

export type ClaimableDetailRecord = Pick<Claimable, "id" | "amount" | "asset" | "last_modified_ledger"> & {
  sponsor?: string | null;
  last_modified_time?: string | null;
  claimants: { destination: string; predicate?: unknown }[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function hasClaimableBalanceIdentity(value: unknown, id: string): value is Record<string, unknown> {
  const requested = claimableBalanceHex(id);
  return requested !== null && isObject(value) && claimableBalanceHex(value.id) === requested;
}

function isAccount(value: unknown): value is string {
  return typeof value === "string" && StrKey.isValidEd25519PublicKey(value);
}

export function isClaimableAmount(value: unknown): value is string {
  const units = parseUnsignedStellarAmount(value);
  return units !== null && units <= MAX_CLAIMABLE_AMOUNT;
}

export function isClaimableClaimantList(value: unknown): value is ClaimableDetailRecord["claimants"] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_CLAIMANTS &&
    value.every(claimant => isObject(claimant) && isAccount(claimant.destination));
}

export function isClaimableModificationLedger(value: unknown): value is number {
  return typeof value === "number" && ledgerDetailSequence(String(value)) !== null;
}

export function isClaimableDetailRecord(value: unknown, id: string): value is ClaimableDetailRecord {
  if (!hasClaimableBalanceIdentity(value, id)) return false;
  const { asset, amount, sponsor, last_modified_ledger, last_modified_time, claimants } = value;
  return typeof asset === "string" && isCanonicalClassicAssetId(asset) &&
    isClaimableAmount(amount) &&
    (sponsor == null || sponsor === "" || isAccount(sponsor)) &&
    isClaimableModificationLedger(last_modified_ledger) &&
    (last_modified_time == null || recordedChainTime.safeParse(last_modified_time).success) &&
    isClaimableClaimantList(claimants);
}

export function parseClaimableDetail(value: unknown, id: string): ClaimableDetailRecord {
  if (!isClaimableDetailRecord(value, id))
    throw new Error("The source did not return a valid record for this claimable balance. Please try again.");
  return value;
}
