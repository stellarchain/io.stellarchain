"use client";

import { useCallback, useEffect, useRef } from "react";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import { loadMarketHistory } from "@/lib/market-history";
import { marketHistoryResolution, type MarketCustomRange, type MarketHistoryRange } from "@/lib/market-detail";
import type { MarketIdentity } from "@/lib/asset-markets";

async function visible(signal: AbortSignal) {
  signal.throwIfAborted();
  if (!document.hidden) return;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => { document.removeEventListener("visibilitychange", check); signal.removeEventListener("abort", cancel); };
    const check = () => { if (!document.hidden) { cleanup(); resolve(); } };
    const cancel = () => { cleanup(); reject(signal.reason); };
    document.addEventListener("visibilitychange", check);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
  });
}

export function useMarketHistory(identity: MarketIdentity, range: MarketHistoryRange, enabled = true, custom?: MarketCustomRange) {
  const { base, counter } = identity, from = custom?.from, through = custom?.through;
  const active = useRef<AbortController | null>(null), paused = useExplorerPaused();
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController(); active.current = controller;
    return loadMarketHistory({ base, counter }, range, Date.now(), async path => {
      await visible(controller.signal);
      return cachedRead<unknown>(path, !path.startsWith("/accounts/"));
    }, { signal: controller.signal, custom: from && through ? { from, through } : undefined });
  }, [base, counter, range, from, through]);
  useEffect(() => () => active.current?.abort(), [load, paused]);
  const key = `market-history:${base}:${counter}:${range}:${range === "custom" ? `${from}:${through}` : ""}`;
  const history = useExplorerQuery(enabled ? key : null, load, { refreshInterval: 0 });
  const retry = history.retry;
  // A window Orion could not fill comes back empty and incomplete. Read once more after the
  // relay's 10-second cache expires, so a transient gap fills in place; once per selection.
  const healed = useRef<string | null>(null), unfilled = history.data?.unfilled ?? 0;
  useEffect(() => {
    if (!enabled || paused || !unfilled || healed.current === key) return;
    healed.current = key;
    const timer = setTimeout(retry, 15000);
    return () => clearTimeout(timer);
  }, [enabled, paused, unfilled, key, retry]);
  useEffect(() => {
    if (!enabled || paused || range === "custom") return;
    // Re-read once each bucket completes: a UTC day, or 5 minutes for the week.
    const step = marketHistoryResolution(range);
    let bucket = Math.floor(Date.now() / step);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const advance = () => {
      if (timer) clearTimeout(timer);
      if (document.hidden) return;
      const current = Math.floor(Date.now() / step);
      if (current !== bucket) { bucket = current; retry(); }
      timer = setTimeout(advance, (current + 1) * step - Date.now() + 1000);
    };
    advance();
    document.addEventListener("visibilitychange", advance);
    return () => { if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", advance); };
  }, [enabled, paused, range, retry]);
  return history;
}
