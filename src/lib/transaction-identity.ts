import { isLedgerSequence } from "./ledger-sequence";

export interface TransactionIdentity {
  hash?: unknown;
  inner_transaction?: { hash?: unknown };
  fee_bump_transaction?: { hash?: unknown };
}

export const isTransactionHash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f\d]{64}$/i.test(value);
export const isTransactionAddress = (value: unknown): value is string =>
  typeof value === "string" && /^[GC][A-Z2-7]{55}$/.test(value);
export const isUnsignedIntegerString = (value: unknown): value is string =>
  typeof value === "string" && /^\d+$/.test(value);

export function transactionHashes(transaction: TransactionIdentity) {
  return [
    transaction.hash,
    transaction.inner_transaction?.hash,
    transaction.fee_bump_transaction?.hash,
  ].filter(isTransactionHash);
}

/** Verify supplied outer identities. A fee-bump inner hash identifies its own envelope. */
export function transactionOuterHashEvidence(value: unknown, expected: unknown): boolean | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const transaction = value as TransactionIdentity & { id?: unknown };
  const feeBump = transaction.fee_bump_transaction;
  const feeBumpHash = feeBump && typeof feeBump === "object" && !Array.isArray(feeBump) ? feeBump.hash : undefined;
  const reported = [transaction.hash, transaction.id, feeBumpHash].filter(hash => hash !== undefined);
  if (!reported.length) return null;
  if (!isTransactionHash(expected)) return false;
  const canonical = expected.toLowerCase();
  return reported.every(hash => isTransactionHash(hash) && hash.toLowerCase() === canonical);
}

/** A recognized paging token is independent ledger evidence. Older tokens carry no order. */
export function transactionLedgerAgrees(ledger: unknown, order: { ledger: number } | null): ledger is number {
  return isLedgerSequence(ledger) && (order === null || order.ledger === ledger);
}
