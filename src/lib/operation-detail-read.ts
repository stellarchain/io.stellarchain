import { recordedChainTime } from "./recorded-chain-time";
import { isTransactionHash } from "./transaction-identity";
import type { EvidenceOperation } from "./transaction-evidence";

const MAX_OPERATION_ID = BigInt("18446744073709551615");
const invalidOperation = "The source did not return a valid record for this operation. Please try again.";

/** Compare public decimal identifiers without assuming all records expose a modern signed TOID. */
export function operationDetailId(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const id = value.replace(/^0+/, "");
  return id && id.length <= 20 && BigInt(id) <= MAX_OPERATION_ID ? id : null;
}

interface OperationParentRecord extends Record<string, unknown> {
  id: string;
  transaction_hash: string;
}

/** The effect page needs just the operation identity and its transaction link. */
export function isOperationParentRecord(raw: unknown, requested: string): raw is OperationParentRecord {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const row = raw as Record<string, unknown>;
  const id = operationDetailId(requested);
  return id !== null && operationDetailId(row.id) === id &&
    (row.paging_token === undefined || operationDetailId(row.paging_token) === id) &&
    isTransactionHash(row.transaction_hash);
}

function hasOperationMetadata(row: unknown, requested: string): row is OperationParentRecord & {
  type: string; source_account: string; created_at: string;
} {
  return isOperationParentRecord(row, requested) && typeof row.type === "string" && row.type.length > 0 &&
    typeof row.source_account === "string" && row.source_account.length > 0 &&
    recordedChainTime.safeParse(row.created_at).success;
}

export function isOperationDetailRecord(row: unknown, requested: string): row is EvidenceOperation & { created_at: string } {
  return hasOperationMetadata(row, requested) &&
    (row.transaction_successful === undefined || typeof row.transaction_successful === "boolean");
}

export function parseOperationPreview(raw: unknown, requested: string) {
  if (!hasOperationMetadata(raw, requested)) throw Error(invalidOperation);
  return raw;
}

export function parseOperationDetail(raw: unknown, requested: string) {
  if (!isOperationDetailRecord(raw, requested)) throw Error(invalidOperation);
  return raw;
}
