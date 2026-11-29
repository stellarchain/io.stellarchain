"use client";

import { useCallback, useEffect, useRef } from "react";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import { useHistoryScope } from "./use-history-scope";
import { controlledHistoryRead } from "@/lib/history-control";
import { loadMarketHistory } from "@/lib/market-history";
import { marketHistoryResolution, type MarketCustomRange, type MarketHistory, type MarketHistoryRange } from "@/lib/market-detail";
import type { MarketIdentity } from "@/lib/market-identity";

import { waitForPageVisible } from "./use-page-visible";

export function useMarketHistory(identity: MarketIdentity, range: MarketHistoryRange, enabled = true, custom?: MarketCustomRange) {
  const { base, counter } = identity, from = custom?.from, through = custom?.through;
  const key = `market-history:${base}:${counter}:${range}:${range === "custom" ? `${from}:${through}` : ""}`;
  const paused = useExplorerPaused();
  const scoped = useHistoryScope(enabled ? key : null);
  const pending = useRef<{ key: string; signal?: AbortSignal; promise: Promise<MarketHistory> }>(undefined);
  // A pause rejoins the current walk. Effect cleanup can cancel it before reattachment.
  const load = useCallback(() => {
    const existing = pending.current;
    if (existing?.key === key && !existing.signal?.aborted) return existing.promise;
    return scoped(control => {
      const promise = loadMarketHistory(
        { base, counter }, range, Date.now(),
        controlledHistoryRead(control, path => cachedRead<unknown>(path, !path.startsWith("/accounts/"))),
        { signal: control.signal, custom: from && through ? { from, through } : undefined },
      );
      const attempt = { key, signal: control.signal, promise };
      pending.current = attempt;
      return promise.finally(() => {
        if (pending.current === attempt) pending.current = undefined;
      });
    });
  }, [key, scoped, base, counter, range, from, through]);
  const history = useExplorerQuery(enabled ? key : null, load, { refreshInterval: 0 });
  const { rateLimited, refresh } = history;
  const completedThrough = history.data?.to;
  const { refreshing, error } = history;
  useEffect(() => {
    if (!enabled || paused || range === "custom" || refreshing || error || completedThrough === undefined) return;
    const step = marketHistoryResolution(range);
    // An in-flight walk can settle after its window's final bucket changed.
    if (completedThrough < Math.floor(Date.now() / step) * step) refresh();
  }, [enabled, paused, range, refreshing, error, completedThrough, refresh]);
  // A window Orion could not fill comes back empty and incomplete. Read once more after the
  // relay's 10-second cache expires, so a transient gap fills in place; once per selection.
  const healed = useRef<string | null>(null), unfilled = history.data?.unfilled ?? 0;
  useEffect(() => {
    if (!enabled || paused || rateLimited || !unfilled || healed.current === key) return;
    const waiting = new AbortController();
    const timer = setTimeout(() => {
      void waitForPageVisible(waiting.signal).then(() => {
        if (!waiting.signal.aborted && refresh()) healed.current = key;
      }, () => { /* Cleanup canceled the pending repair. */ });
    }, 15000);
    return () => { clearTimeout(timer); waiting.abort(); };
  }, [enabled, paused, rateLimited, unfilled, key, refresh]);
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
      if (current !== bucket) { bucket = current; refresh(); }
      timer = setTimeout(advance, (current + 1) * step - Date.now() + 1000);
    };
    advance();
    document.addEventListener("visibilitychange", advance);
    return () => { if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", advance); };
  }, [enabled, paused, range, refresh]);
  return history;
}
