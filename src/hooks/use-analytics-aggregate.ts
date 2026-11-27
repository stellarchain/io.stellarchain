"use client";
import { useCallback, useRef } from "react";
import { analyticsObservedView } from "@/lib/analytics-observed";
import { loadAnalyticsAggregateHistory } from "@/lib/analytics-aggregate-history";
import { analyticsAggregatePath } from "@/lib/analytics-aggregates";
import type { AnalyticsRange } from "@/lib/analytics-model";
import { controlledHistoryRead } from "@/lib/history-control";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { useHistoryScope } from "./use-history-scope";

export function useAnalyticsAggregate(
  id: string,
  range: AnalyticsRange,
  measure = "operations",
  enabled = true,
) {
  const forceNext = useRef(false);
  const path = enabled ? analyticsAggregatePath(id, range, measure) : null;
  const readHistory = useHistoryScope(path);
  const { from, to, granularity } = range;
  const load = useCallback(() => readHistory(async control => {
    const force = forceNext.current;
    forceNext.current = false;
    return analyticsObservedView(
      await loadAnalyticsAggregateHistory(
        id,
        { from, to, granularity },
        measure,
        controlledHistoryRead(control, path => cachedRead<unknown>(path, force)),
      ),
    );
  }), [id, from, to, granularity, measure, readHistory]);
  const query = useExplorerQuery(path, load, {
    refreshInterval: range.preset === "all" ? 0 : 60000,
  });
  return {
    ...query,
    retry: () => {
      forceNext.current = true;
      query.retry();
    },
  };
}
