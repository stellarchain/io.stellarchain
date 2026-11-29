interface TransactionIdentity {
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

export function isTransactionDetailRecord(value: unknown, requested: string): boolean {
  if (!value || typeof value !== "object") return false;
  const transaction = value as TransactionIdentity & Record<string, unknown>;
  const { ledger, operation_count: operations } = transaction;
  const normalized = requested.toLowerCase();
  return (
    isTransactionHash(transaction.hash) &&
    transactionHashes(transaction).some((hash) => hash.toLowerCase() === normalized) &&
    typeof transaction.successful === "boolean" &&
    isTransactionAddress(transaction.source_account) &&
    typeof ledger === "number" && Number.isSafeInteger(ledger) && ledger >= 1 &&
    typeof operations === "number" && Number.isSafeInteger(operations) && operations >= 1 && operations <= 100 &&
    typeof transaction.created_at === "string" && Number.isFinite(Date.parse(transaction.created_at)) &&
    isUnsignedIntegerString(transaction.fee_charged) &&
    (transaction.max_fee === undefined || isUnsignedIntegerString(transaction.max_fee))
  );
}
