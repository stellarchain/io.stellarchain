"use client";
import { useCallback } from "react";
import {
  activityAggregatePath,
  parseActivityAggregate,
} from "@/lib/account-activity";
import {
  fullHistoryKey,
  loadFullActivityHistory,
} from "@/lib/account-history-window";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import type { AccountHistoryWindow } from "@/lib/account-history-range";
import { useHistoryScope } from "./use-history-scope";

export function useAccountActivitySummary(
  id: string,
  observedAt: number,
  days: number,
  enabled: boolean,
  selected?: AccountHistoryWindow | null,
) {
  const day = observedAt > 0 ? Math.floor(observedAt / 86400000) : 0;
  const from = selected?.from, to = selected?.to;
  const path = enabled && selected !== null
    ? days === 0 || selected
      ? fullHistoryKey(id, observedAt, "activity", selected)
      : activityAggregatePath(id, observedAt, days)
    : null;
  const readHistory = useHistoryScope(path);
  const loader = useCallback((fresh: boolean) => readHistory(async control => {
    if (days === 0 || from && to)
      return loadFullActivityHistory(id, day * 86400000, (path) =>
        cachedRead<unknown>(path, fresh),
        from && to ? { from, to } : undefined,
        control,
      );
    const url = new URL(path!, "https://explorer.invalid");
    return parseActivityAggregate(await cachedRead<unknown>(path!, fresh), {
      accountId: id,
      from: url.searchParams.get("from")!,
      to: url.searchParams.get("to")!,
    });
  }), [id, path, days, day, from, to, readHistory]);
  // Account SSE stages changes. Applying them explicitly refreshes this snapshot.
  return useExplorerQuery(path, loader, { refreshInterval: 0 });
}
