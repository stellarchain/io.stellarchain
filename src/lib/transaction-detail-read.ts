import { isLedgerSequence } from "./ledger-sequence";
import { parseTransactionToid } from "./operation-toid";
import { transactionResultAgrees, type EvidenceTransaction } from "./transaction-evidence";
import {
  isTransactionAddress,
  isTransactionHash,
  isUnsignedIntegerString,
  transactionHashes,
  type TransactionIdentity,
} from "./transaction-identity";

export interface DetailTransaction extends EvidenceTransaction {
  inner_transaction?: { hash?: string; signatures?: string[] };
  fee_bump_transaction?: { hash?: string; signatures?: string[] };
  signatures?: string[];
  preconditions?: Record<string, unknown>;
}

export function isTransactionDetailRecord(value: unknown, requested: string): boolean {
  if (!value || typeof value !== "object") return false;
  const transaction = value as TransactionIdentity & Record<string, unknown>;
  const { ledger, operation_count: operations } = transaction;
  const normalized = requested.toLowerCase();
  const innerHash = transaction.inner_transaction?.hash;
  const toid = parseTransactionToid(transaction.paging_token);
  return (
    isTransactionHash(transaction.hash) &&
    transactionHashes(transaction).some((hash) => hash.toLowerCase() === normalized) &&
    typeof transaction.successful === "boolean" &&
    isTransactionAddress(transaction.source_account) &&
    isLedgerSequence(ledger) && (toid === null || toid.ledger === ledger) &&
    typeof operations === "number" && Number.isSafeInteger(operations) && operations >= 1 && operations <= 100 &&
    typeof transaction.created_at === "string" && Number.isFinite(Date.parse(transaction.created_at)) &&
    isUnsignedIntegerString(transaction.fee_charged) &&
    (transaction.max_fee === undefined || isUnsignedIntegerString(transaction.max_fee)) &&
    transactionResultAgrees(transaction.result_xdr, transaction.successful, isTransactionHash(innerHash) ? innerHash : undefined)
  );
}

export function parseTransactionDetail(raw: unknown, requested: string): DetailTransaction {
  if (!isTransactionDetailRecord(raw, requested))
    throw new Error(
      "The source did not return a valid record for this transaction. Please try again.",
    );
  return raw as DetailTransaction;
}
