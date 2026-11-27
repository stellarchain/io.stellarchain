"use client";
import { useCallback, useRef } from "react";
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
  const forceNext = useRef(false);
  const day = observedAt > 0 ? Math.floor(observedAt / 86400000) : 0;
  const from = selected?.from, to = selected?.to;
  const path = enabled && selected !== null
    ? days === 0 || selected
      ? fullHistoryKey(id, observedAt, "activity", selected)
      : activityAggregatePath(id, observedAt, days)
    : null;
  const readHistory = useHistoryScope(path);
  const loader = useCallback(() => readHistory(async control => {
    const force = forceNext.current;
    forceNext.current = false;
    if (days === 0 || from && to)
      return loadFullActivityHistory(id, day * 86400000, (path) =>
        cachedRead<unknown>(path, force),
        from && to ? { from, to } : undefined,
        control,
      );
    const url = new URL(path!, "https://explorer.invalid");
    return parseActivityAggregate(await cachedRead<unknown>(path!, force), {
      accountId: id,
      from: url.searchParams.get("from")!,
      to: url.searchParams.get("to")!,
    });
  }), [id, path, days, day, from, to, readHistory]);
  // Account SSE stages changes. Applying them explicitly refreshes this snapshot.
  const query = useExplorerQuery(path, loader, { refreshInterval: 0 });
  return {
    ...query,
    retry: () => {
      forceNext.current = true;
      query.retry();
    },
  };
}
