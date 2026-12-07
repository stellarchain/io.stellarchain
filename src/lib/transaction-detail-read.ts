import { parseTransactionToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import type { EvidenceTransaction } from "./transaction-evidence";
import { transactionResultAgrees } from "./transaction-xdr";
import {
  isTransactionAddress,
  isTransactionHash,
  isUnsignedIntegerString,
  transactionHashes,
  transactionLedgerAgrees,
  type TransactionIdentity,
} from "./transaction-identity";

const OPERATION_PARENT = "operation_parent";
const OPERATION_PARENT_QUERY = `?${OPERATION_PARENT}=1`;

/** Ask the local relay for evidence that will be checked against a loaded operation. */
export function operationParentPath(hash: unknown): string | null {
  return isTransactionHash(hash) ? `/transactions/${hash}${OPERATION_PARENT_QUERY}` : null;
}

export function operationParentReadMode(url: URL): "ordinary" | "operation-parent" | "invalid" {
  const params = url.searchParams;
  if (!params.has(OPERATION_PARENT)) return "ordinary";
  const [, scope, hash, extra] = url.pathname.split("/");
  return url.origin === ORION_ORIGIN && !url.username && !url.password && !url.hash &&
    scope === "transactions" && isTransactionHash(hash) && extra === undefined &&
    params.size === 1 && params.get(OPERATION_PARENT) === "1"
    ? "operation-parent" : "invalid";
}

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
    transactionLedgerAgrees(ledger, toid) &&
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
