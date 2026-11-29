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
