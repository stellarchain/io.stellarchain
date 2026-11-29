import { transactionResultAgrees } from "./transaction-evidence";
import {
  isTransactionAddress,
  isTransactionHash,
  isUnsignedIntegerString,
  transactionHashes,
  type TransactionIdentity,
} from "./transaction-identity";

export function isTransactionDetailRecord(value: unknown, requested: string): boolean {
  if (!value || typeof value !== "object") return false;
  const transaction = value as TransactionIdentity & Record<string, unknown>;
  const { ledger, operation_count: operations } = transaction;
  const normalized = requested.toLowerCase();
  const innerHash = transaction.inner_transaction?.hash;
  return (
    isTransactionHash(transaction.hash) &&
    transactionHashes(transaction).some((hash) => hash.toLowerCase() === normalized) &&
    typeof transaction.successful === "boolean" &&
    isTransactionAddress(transaction.source_account) &&
    typeof ledger === "number" && Number.isSafeInteger(ledger) && ledger >= 1 &&
    typeof operations === "number" && Number.isSafeInteger(operations) && operations >= 1 && operations <= 100 &&
    typeof transaction.created_at === "string" && Number.isFinite(Date.parse(transaction.created_at)) &&
    isUnsignedIntegerString(transaction.fee_charged) &&
    (transaction.max_fee === undefined || isUnsignedIntegerString(transaction.max_fee)) &&
    transactionResultAgrees(transaction.result_xdr, transaction.successful, isTransactionHash(innerHash) ? innerHash : undefined)
  );
}
