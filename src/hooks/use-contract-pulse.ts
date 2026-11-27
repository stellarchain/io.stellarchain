"use client";

import { useCallback, useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { analyticsRange, contractStatisticsPath, dayChunks, parseContractDays, trimLeadingIdle, type StatisticsCollection } from "@/lib/contract-analytics";
import { contractCallsPath, contractCallSummary, type ContractCallCollection } from "@/lib/contract-detail";

/**
 * One contract's daily statistics for the last `days` UTC days, today's open
 * bucket included. The range is anchored to the day, so the live clock does not
 * refetch it, and it reads the same paths as the Analytics section, so the two
 * share one cached response.
 */
export function useContractHistory(id: string, days = 30) {
  const { now } = useStellar();
  const today = now > 0 ? new Date(now).toISOString().slice(0, 10) : null;
  const range = useMemo(() => (today ? analyticsRange(Date.parse(today), days) : null), [today, days]);
  const from = range?.from,
    to = range?.to;
  const loader = useCallback(async () => {
    const pages = await Promise.all(dayChunks({ from: from!, to: to! }).map((chunk) => cachedRead<StatisticsCollection>(contractStatisticsPath(id, chunk))));
    return pages.flatMap((page) => page._embedded.records);
  }, [id, from, to]);
  const read = useExplorerQuery(from && to ? `contract-history:${id}:${from}:${to}` : null, loader, { refreshInterval: 120000 });
  const history = useMemo(() => trimLeadingIdle(parseContractDays(read.data ?? [])), [read.data]);
  return { days: history, loading: read.loading || !range, error: read.error };
}
export type ContractHistory = ReturnType<typeof useContractHistory>;

/**
 * The contract's newest retained calls (one page, at most 200), re-read twice a
 * minute. The Calls section streams; an overview only needs a recent sample,
 * and a board that re-sorts on every ledger is restless.
 */
export function useContractLatestCalls(id: string) {
  const path = contractCallsPath(id, {});
  const loader = useCallback(() => cachedRead<ContractCallCollection>(path, true), [path]);
  const read = useExplorerQuery("contract-pulse:" + path, loader, { refreshInterval: 30000 });
  const summary = useMemo(() => contractCallSummary(read.data?._embedded.records ?? [], id), [read.data, id]);
  return { summary, loading: read.loading, error: read.error };
}
export type ContractLatestCalls = ReturnType<typeof useContractLatestCalls>;
