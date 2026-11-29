"use client";
import { useEffect, useReducer, useState } from "react";
import { orionJson } from "@/lib/stellar";
import { readableError } from "@/lib/orion-error";
import type { AssetMarket } from "@/lib/asset-markets";
import { marketIdentity } from "@/lib/market-identity";
import {
  MAX_ORDER_BOOK_LEVELS,
  marketDepth,
  marketOrderBookPath,
  parseMarketOrderBook,
} from "@/lib/market-detail";
import { createQueuedReadCache } from "@/lib/read-queue";
import { useExplorerPaused } from "./explorer-pause-context";
import { usePageVisible } from "./use-page-visible";

export type MarketDepth = NonNullable<ReturnType<typeof marketDepth>>;
interface DepthRead {
  depth: MarketDepth | null;
  fetched: string;
}

// Reuse a completed order-book read for one minute.
const readDepth = createQueuedReadCache<DepthRead>(60000);

/**
 * ±2% order-book depth for one classic Stellar DEX market, measured once its
 * cell is on screen and while updates are live and the tab is visible.
 */
export function useMarketDepth(row: AssetMarket, visible: boolean) {
  const paused = useExplorerPaused(),
    pageVisible = usePageVisible();
  const supported =
    row.venue === "sdex" &&
    [row.base_asset, row.counter_asset].every(
      (asset) => asset === "native" || asset.includes(":"),
    );
  const path = supported
    ? marketOrderBookPath(marketIdentity(row.base_asset, row.counter_asset), MAX_ORDER_BOOK_LEVELS)
    : null;
  const [result, setResult] = useState<{ path: string; read?: DepthRead; error?: string }>();
  const [attempt, nextAttempt] = useReducer((value: number) => value + 1, 0);
  const { base_asset: base, counter_asset: counter } = row;
  useEffect(() => {
    if (!path || !visible || paused || !pageVisible) return;
    let active = true;
    const { read, release } = readDepth(path, async () => ({
      depth: marketDepth(
        parseMarketOrderBook(await orionJson<unknown>(path), marketIdentity(base, counter), MAX_ORDER_BOOK_LEVELS),
        MAX_ORDER_BOOK_LEVELS,
      ),
      fetched: new Date().toISOString(),
    }));
    read.then(
      (read) => active && setResult({ path, read }),
      (error: unknown) => active && setResult({ path, error: readableError(error) }),
    );
    return () => {
      active = false;
      release();
    };
  }, [path, base, counter, visible, paused, pageVisible, attempt]);
  const current = result?.path === path ? result : undefined;
  return {
    supported,
    depth: current?.read?.depth ?? null,
    fetched: current?.read?.fetched,
    error: current?.error,
    loading: supported && !current,
    retry: () => {
      setResult(undefined);
      nextAttempt();
    },
  };
}
