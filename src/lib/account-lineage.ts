import { operationParentToken, parseOperationToid } from "./operation-toid";
import { recordedOperationTime } from "./recorded-operation-time";
import { isUnsignedStellarAmount } from "./stellar-amount";

/**
 * Where an account came from. An account exists because a `create_account`
 * operation funded it, so its earliest operation names its creator. The read is
 * `/accounts/{id}/operations?order=asc&limit=1`; nothing here infers a creator
 * that the record does not state.
 */

/** The earliest operation of an account, as far as the origin reads it. */
export interface LineageOperation {
  type: string;
  id?: string;
  paging_token?: string;
  created_at?: string;
  transaction_hash?: string;
  transaction_successful?: boolean;
  source_account?: string;
  funder?: string;
  account?: string;
  starting_balance?: string;
}

export type AccountOrigin =
  | {
      status: "created";
      funder: string;
      at: string;
      /** Exact XLM amount the creator funded the account with. */
      startingBalance: string;
      transaction: string;
      /** Ledger verified by the creating operation's identity. */
      ledger: number | null;
    }
  | { status: "unavailable"; reason: "empty" | "not-creation" | "invalid-time" };

const ACCOUNT = /^G[A-Z2-7]{55}$/,
  INTEGER = /^\d{1,19}$/,
  HASH = /^[a-f0-9]{64}$/,
  SHIFT = BigInt(32);
const MAX_SEQUENCE = BigInt("9223372036854775807");

/** The operation ledger, confirmed by its second identity field when supplied. */
export function ledgerOfToken(token: string | undefined, matchingId?: string): number | null {
  const operation = typeof token === "string" ? parseOperationToid(token) : null;
  if (!operation || operationParentToken(operation) === null) return null;
  if (matchingId == null) return operation.ledger;
  return typeof matchingId === "string" && parseOperationToid(matchingId)?.id === operation.id
    ? operation.ledger : null;
}

/** What the earliest recorded operation of `account` says about its creation. */
export function accountOrigin(account: string, first: LineageOperation | undefined): AccountOrigin {
  if (!first) return { status: "unavailable", reason: "empty" };
  const funder = first.funder ?? first.source_account;
  if (
    first.type !== "create_account" ||
    first.account !== account ||
    first.transaction_successful === false ||
    !funder ||
    !ACCOUNT.test(funder) ||
    !first.transaction_hash ||
    !HASH.test(first.transaction_hash) ||
    !isUnsignedStellarAmount(first.starting_balance)
  )
    return { status: "unavailable", reason: "not-creation" };
  const at = recordedOperationTime.safeParse(first.created_at);
  if (!at.success) return { status: "unavailable", reason: "invalid-time" };
  const ledger = first.paging_token == null
    ? ledgerOfToken(first.id) : ledgerOfToken(first.paging_token, first.id);
  return { status: "created", funder, at: at.data, startingBalance: first.starting_balance, transaction: first.transaction_hash, ledger };
}

/** The earliest recorded operation as a fact of its own, for an account whose creation is not recorded. */
export function earliestRecord(first: LineageOperation | undefined): { type: string; at: string; transaction: string } | null {
  if (!first || !/^[a-z_]{1,48}$/.test(first.type) || !first.transaction_hash || !HASH.test(first.transaction_hash)) return null;
  const at = recordedOperationTime.safeParse(first.created_at);
  return at.success ? { type: first.type, at: at.data, transaction: first.transaction_hash } : null;
}

/**
 * The ledger an account's sequence number started from. A new account's
 * sequence is its creation ledger shifted left 32 bits, and each transaction
 * adds one, so the high half still names that ledger unless the sequence was
 * bumped. Null for a missing or zero sequence.
 */
export function sequenceLedger(sequence: unknown): number | null {
  if (typeof sequence !== "string" || !INTEGER.test(sequence)) return null;
  const value = BigInt(sequence);
  if (value > MAX_SEQUENCE) return null;
  const ledger = Number(value >> SHIFT);
  return ledger > 0 ? ledger : null;
}

/**
 * True when the account's sequence number starts after its first creation: it
 * was merged and created again since, or its sequence was bumped. The first
 * creator is then not necessarily who funded the account that exists now.
 */
export function createdAgain(origin: AccountOrigin, sequence: string | undefined): boolean {
  if (origin.status !== "created" || origin.ledger === null) return false;
  const started = sequenceLedger(sequence);
  return started !== null && started > origin.ledger;
}
