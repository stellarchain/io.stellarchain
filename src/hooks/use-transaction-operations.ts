"use client";

import { useCallback } from "react";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { parseTransactionToid } from "@/lib/operation-toid";
import { isTransactionHash } from "@/lib/transaction-identity";
import {
  parseTransactionOperations,
  transactionOperationsPath,
  type TransactionOperationParent,
} from "@/lib/transaction-operation-read";

export function useTransactionOperations(transaction: TransactionOperationParent, enabled = true) {
  const { hash, ledger, operation_count, successful } = transaction;
  const pagingToken = parseTransactionToid(transaction.paging_token)?.id;
  const inner = transaction.inner_transaction?.hash;
  const feeBump = transaction.fee_bump_transaction?.hash;
  const innerHash = isTransactionHash(inner) ? inner : undefined;
  const feeBumpHash = isTransactionHash(feeBump) ? feeBump : undefined;
  const path = enabled && isTransactionHash(hash) ? transactionOperationsPath(hash) : null;
  // A stronger parent witness must re-admit the same URL before exposing its rows.
  const key = path ? JSON.stringify([path, ledger, operation_count, successful, pagingToken, innerHash, feeBumpHash]) : null;
  const load = useCallback(
    (fresh: boolean) => cachedRead(path!, fresh, value => parseTransactionOperations(value, {
      hash,
      ledger,
      operation_count,
      paging_token: pagingToken,
      successful,
      inner_transaction: { hash: innerHash },
      fee_bump_transaction: { hash: feeBumpHash },
    })),
    [path, hash, ledger, operation_count, pagingToken, successful, innerHash, feeBumpHash],
  );
  return useExplorerQuery(key, load, { refreshInterval: 0 });
}
