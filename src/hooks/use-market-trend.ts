"use client";
import { useEffect, useState } from "react";
import { orionJson } from "@/lib/stellar";
import { readableError } from "@/lib/orion-error";
import {
  marketTrend,
  marketTrendWindow,
  type AssetMarket,
  type MarketTrend,
} from "@/lib/asset-markets";
import { marketIdentity } from "@/lib/market-identity";
import { marketHistoryWindowPath, parseMarketHistory } from "@/lib/market-detail";
import { createQueuedReadCache } from "@/lib/read-queue";
import { useExplorerPaused } from "./explorer-pause-context";
import { usePageVisible } from "./use-page-visible";

// The request path includes the completed UTC window, so a complete window is
// final. One Orion has not finished covering is kept for a minute, then read again.
const readTrend = createQueuedReadCache<MarketTrend>(trend => (trend.complete ? Infinity : 60000));

/**
 * 7D trend for one classic Stellar DEX market, read only once the row is on
 * screen and while updates are live and the tab is visible. `now` is the
 * network clock, so the window follows completed UTC days.
 */
export function useMarketTrend(row: AssetMarket, visible: boolean, now: number) {
  const paused = useExplorerPaused(),
    pageVisible = usePageVisible();
  // Trade aggregations cover classic trades; other venues have no 7D series here.
  const supported = row.venue === "sdex";
  let path: string | null = null;
  if (supported && now > 0) {
    const window = marketTrendWindow(now);
    path = marketHistoryWindowPath(
      marketIdentity(row.base_asset, row.counter_asset),
      window.from,
      window.to,
    );
  }
  const [result, setResult] = useState<{
    path: string;
    trend?: MarketTrend;
    error?: string;
  }>();
  useEffect(() => {
    if (!path || !visible || paused || !pageVisible) return;
    let active = true;
    const { read, release } = readTrend(path, async () =>
      marketTrend(parseMarketHistory(await orionJson<unknown>(path), path)),
    );
    read.then(
      (trend) => active && setResult({ path, trend }),
      (error: unknown) => active && setResult({ path, error: readableError(error) }),
    );
    return () => {
      active = false;
      release();
    };
  }, [path, visible, paused, pageVisible]);
  const current = result?.path === path ? result : undefined;
  return {
    supported,
    trend: current?.trend,
    error: current?.error,
    loading: supported && !current,
  };
}
