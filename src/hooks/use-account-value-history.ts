"use client";

import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { useCallback } from "react";
import {
  accountValueHistoryPath,
  parseAccountValueHistory,
} from "@/lib/account-value-history";
import {
  fullHistoryKey,
  loadFullValueHistory,
} from "@/lib/account-history-window";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import type { AccountHistoryWindow } from "@/lib/account-history-range";
import { loadAnalyticsHistory, type Observation } from "@/lib/analytics-model";
import { dayOffset } from "@/lib/utc-day";
import { loadCexCandleHistory } from "@/lib/cex-prices";
import { controlledHistoryRead } from "@/lib/history-control";
import { usdAccountHistory } from "@/lib/usd-value-history";
import type { PriceDay } from "@/lib/explorer-discovery";
import { useHistoryScope } from "./use-history-scope";

export function useAccountValueHistory(
  id: string,
  observedAt: number,
  days: number,
  selected?: AccountHistoryWindow | null,
) {
  const day = observedAt > 0 ? Math.floor(observedAt / 86400000) : 0;
  const from = selected?.from, to = selected?.to;
  const path = !IS_MAINNET || selected === null ? null :
    days === 0 || selected
      ? fullHistoryKey(id, observedAt, "value-history", selected)
      : accountValueHistoryPath(id, observedAt, days);
  const readHistory = useHistoryScope(path);
  const loader = useCallback((fresh: boolean) => readHistory(async control => {
    const history = days === 0 || from && to
      ? await loadFullValueHistory(id, day * 86400000, (path) =>
        cachedRead<unknown>(path, fresh),
        from && to ? { from, to } : undefined,
        control,
      ) : await (async () => {
    const url = new URL(path!, "https://explorer.invalid");
    return parseAccountValueHistory(await cachedRead<unknown>(path!, fresh), {
      accountId: id,
      from: url.searchParams.get("from")!,
      to: url.searchParams.get("to")!,
    });
    })();
    control.signal?.throwIfAborted();
    const through = dayOffset(history.range.to, -1);
    const cexPath = "/prices/cex/candles?" + new URLSearchParams({ interval: "1d", quote: "USD", from: history.range.from, to: through, limit: "5000", order: "asc" });
    const [cex, dex] = await Promise.all([
      loadCexCandleHistory(cexPath, "1d", "USD", (path) => cachedRead<unknown>(path, fresh), control),
      loadAnalyticsHistory("markets/vwap", through, history.range.from, controlledHistoryRead(control, path =>
        cachedRead<{
          _embedded: { records: Observation[] };
          _links?: { next?: { href?: string } };
          has_more?: boolean;
        }>(path, fresh),
      )),
    ]);
    return usdAccountHistory(history, dex._embedded.records as unknown as PriceDay[], cex.records);
  }), [id, path, days, day, from, to, readHistory]);
  return useExplorerQuery(path, loader, { refreshInterval: 0 });
}
