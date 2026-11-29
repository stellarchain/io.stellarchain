"use client";

import { useCallback, useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useHistoryLoader } from "@/hooks/use-history-scope";
import { analyticsRange, contractStatisticsPath, dayChunks, parseContractDailyRecords, parseContractDays, trimLeadingIdle, type ContractDailyRange, type StatisticsRecord } from "@/lib/contract-analytics";
import { contractCallsPath, contractCallSummary, parseContractInvocationPage } from "@/lib/contract-detail";
import type { HistoryReadControl } from "@/lib/history-control";
import { readFailure } from "@/lib/orion-error";

/** Read the same daily series in API-sized chunks for Overview and Insights. */
export function useContractDailyRead<T extends { date: string }>(
  path: (id: string, range: ContractDailyRange) => string,
  id: string,
  range: ContractDailyRange | null,
  refreshInterval = 60000,
) {
  const from = range?.from, to = range?.to;
  const key = from && to ? path(id, { from, to }) : null;
  const read = useCallback(async (control: HistoryReadControl, fresh: boolean) => {
    await control.beforePage?.();
    control.signal?.throwIfAborted();
    const results = await Promise.all(dayChunks({ from: from!, to: to! }).map(async chunk => {
      try {
        const records = await cachedRead(path(id, chunk), fresh, value => parseContractDailyRecords<T>(value, id, chunk));
        return { records };
      } catch (error) {
        // A limited chunk stops the refresh even while other reads are pending.
        if (readFailure(error).status === 429) throw error;
        return { error };
      }
    }));
    control.signal?.throwIfAborted();
    const pages = results.flatMap(result => result.records ? [result.records] : []);
    if (!pages.length) throw results[0]?.error;
    return { records: pages.flat(), failedChunks: results.length - pages.length };
  }, [path, id, from, to]);
  const loader = useHistoryLoader(key, read);
  return useExplorerQuery(key, loader, { refreshInterval });
}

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
  const read = useContractDailyRead<StatisticsRecord>(contractStatisticsPath, id, range, 120000);
  const history = useMemo(() => trimLeadingIdle(parseContractDays(read.data?.records ?? [])), [read.data]);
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
  const loader = useCallback(() => cachedRead(path, true, value => parseContractInvocationPage(value, path)), [path]);
  const read = useExplorerQuery("contract-pulse:" + path, loader, { refreshInterval: 30000 });
  const summary = useMemo(() => contractCallSummary(read.data?._embedded.records ?? [], id), [read.data, id]);
  return { summary, loading: read.loading, error: read.error };
}
export type ContractLatestCalls = ReturnType<typeof useContractLatestCalls>;
