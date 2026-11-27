"use client";
import { useCallback } from "react";
import { CEX_LATEST, parseCexLatest, quoteIsStale } from "@/lib/cex-prices";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

export { useHistoryScope as useCexHistoryScope } from "./use-history-scope";

export function useCexLatest(enabled = true) {
  const loader = useCallback(
    async () => parseCexLatest(await cachedRead<unknown>(CEX_LATEST)),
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
