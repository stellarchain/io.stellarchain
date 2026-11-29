import type { Collection } from "./explorer-discovery";
import { operationParentToken, parseOperationToid, transactionApplicationToken } from "./operation-toid";
import type { EvidenceOperation } from "./transaction-evidence";
import { isTransactionAddress, isTransactionHash, isUnsignedIntegerString, transactionHashes, type TransactionIdentity } from "./transaction-identity";

type TransactionOperationParent = TransactionIdentity & {
  ledger?: number;
  operation_count: number;
  paging_token?: unknown;
  successful?: boolean;
};

export const transactionOperationsPath = (hash: string) => `/transactions/${hash}/operations?limit=200&order=asc&include_failed=true`;

export function isTransactionOperationsRequest(url: URL): boolean {
  const [, collection, hash, records, extra] = url.pathname.split("/");
  const params = url.searchParams;
  return collection === "transactions" && isTransactionHash(hash) && records === "operations" &&
    extra === undefined && params.size === 3 && params.get("limit") === "200" &&
    params.get("order") === "asc" && params.get("include_failed") === "true";
}

export function parseTransactionOperations(raw: unknown, tx: TransactionOperationParent) {
  const rows = (raw as Collection<EvidenceOperation> | null | undefined)?._embedded?.records;
  const hashes = transactionHashes(tx);
  const ids = new Set<bigint>();
  const parentToken = transactionApplicationToken(tx.paging_token);
  if (
    !Array.isArray(rows) ||
    rows.length > tx.operation_count ||
    rows.some((op) => {
      if (
        !op ||
        !isUnsignedIntegerString(op.id) ||
        typeof op.type !== "string" ||
        !isTransactionAddress(op.source_account) ||
        !hashes.includes(op.transaction_hash) ||
        (tx.successful !== undefined && op.transaction_successful !== tx.successful)
      )
        return true;
      const toid = parseOperationToid(op.id);
      const operationToken = toid && operationParentToken(toid);
      // Older and opaque IDs prove no position. When the IDs carry an
      // application order, check membership and bound a witnessed position.
      if (toid && operationToken &&
          ((tx.ledger !== undefined && toid.ledger !== tx.ledger) ||
           (parentToken !== null &&
            (operationToken !== parentToken || toid.position > tx.operation_count))))
        return true;
      const id = BigInt(op.id);
      if (ids.has(id)) return true;
      ids.add(id);
      return false;
    })
  )
    throw new Error(
      "The source returned inconsistent transaction operations. Please try again.",
    );
  return {
    records: [...rows].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)),
    complete: rows.length === tx.operation_count,
  };
}
