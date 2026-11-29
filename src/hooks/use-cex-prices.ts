"use client";
import { useCallback } from "react";
import { CEX_LATEST, parseCexLatest, quoteIsStale } from "@/lib/cex-prices";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

export function useCexLatest(enabled = true) {
  const loader = useCallback(
    (fresh: boolean) => cachedRead(CEX_LATEST, fresh, parseCexLatest),
    [],
  );
  const read = useExplorerQuery(enabled ? CEX_LATEST : null, loader, {
    refreshInterval: 60000,
  });
  return {
    ...read,
    quoteStale:
      !!read.data &&
      (read.stale || quoteIsStale(read.data, read.updatedAt ?? 0)),
  };
}
