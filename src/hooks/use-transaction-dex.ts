"use client";

import { useCallback } from "react";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { parseTransactionDexHistory } from "@/lib/transaction-value";

export function useTransactionDex(path: string | null) {
  const load = useCallback((fresh: boolean) => cachedRead(
    path!, fresh, (value, capturedAt) => parseTransactionDexHistory(value, path!, capturedAt),
  ), [path]);
  return useExplorerQuery(path, load, { refreshInterval: 0 });
}
