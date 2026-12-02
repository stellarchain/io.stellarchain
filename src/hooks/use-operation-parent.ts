"use client";

import { useCallback } from "react";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { operationParentPath, parseTransactionDetail } from "@/lib/transaction-detail-read";

export function useOperationParent(hash?: string, refreshInterval?: number) {
  const path = operationParentPath(hash);
  const load = useCallback((fresh: boolean) =>
    cachedRead(path!, fresh, raw => parseTransactionDetail(raw, hash!)), [hash, path]);
  return useExplorerQuery(path, load, { refreshInterval });
}
