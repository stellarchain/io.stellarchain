"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import type { Collection } from "@/lib/explorer-discovery";
import { mergeRecordPages, nextRecordPath, streamPath } from "@/lib/infinite-records";
import { useExplorerPaused } from "./explorer-pause-context";
import { readFailure, type ReadFailure } from "@/lib/orion-error";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";

/** How often live lists re-read their newest page. */
const LIVE_INTERVAL = 10000;

export function useInfiniteExplorerRead<T extends Collection<unknown>>(
  path: string | null,
  options?: {
    /** Reader for one page; `fresh` asks it to bypass the read cache. */
    read?: (path: string, fresh?: boolean) => Promise<T>;
    validateNext?: (first: T, next: T) => void;
    /**
     * Fixed snapshots retain their loaded pages until a refresh replaces the
     * head. Return a key only when later pages can be reused with the new head.
     */
    snapshotKey?: (first: T) => string | undefined;
    /**
     * Refresh interval for the newest page, in ms, or `false`. Defaults to
     * live (10s) for newest-first lists that are not pinned to a cursor, so
     * every list picks up new records in real time without losing the older
     * pages already loaded.
     */
    live?: number | false;
    /**
     * Also open the endpoint's SSE stream (`cursor=now`) and re-read the
     * newest page when it announces a record. Polling slows while the stream
     * is connected and stays as the fallback.
     */
    stream?: boolean;
  },
) {
  const read = options?.read ?? cachedRead<T>,
    validateNext = options?.validateNext,
    snapshotKey = options?.snapshotKey;
  const live =
    options?.live === false
      ? 0
      : (options?.live ??
        (path && /[?&]order=desc/.test(path) && !/[?&]cursor=/.test(path)
          ? LIVE_INTERVAL
          : 0));
  const loads = useRef<{ path: string | null; count: number }>({
    path: null,
    count: 0,
  });
  const loader = useCallback(() => {
    if (loads.current.path !== path) loads.current = { path, count: 0 };
    // The first read may come from cache; live refreshes must not.
    const fresh = loads.current.count++ > 0;
    return read(path!, fresh);
  }, [path, read]);
  const paused = useExplorerPaused();
  const visible = usePageVisible();
  const [streaming, setStreaming] = useState<string | null>(null);
  const first = useExplorerQuery<T>(path, loader, {
    refreshInterval: live && streaming === path ? Math.max(live, 60000) : live,
  });
  const { refresh: refreshHead, retry: retryHead, rateLimited } = first;
  useEffect(() => {
    if (!options?.stream || !live || !path || paused || !visible || rateLimited || typeof EventSource === "undefined") return;
    const source = new EventSource("/api/horizon" + streamPath(path));
    let timer: ReturnType<typeof setTimeout> | null = null,
      delivered = false;
    source.onerror = () => {
      setStreaming(null);
      // A stream that ends before delivering any record is not live: stop
      // reconnecting and leave updates to polling.
      if (!delivered) source.close();
    };
    source.onmessage = (event) => {
      // Horizon sends a "hello" greeting on connect; only records count.
      if (event.data === '"hello"') return;
      if (!delivered) {
        delivered = true;
        setStreaming(path);
      }
      if (timer) return;
      // Coalesce bursts (many records per ledger) into one head read.
      timer = setTimeout(() => {
        timer = null;
        refreshHead();
      }, 1500);
    };
    return () => {
      if (timer) clearTimeout(timer);
      source.close();
      setStreaming(null);
    };
  }, [options?.stream, live, path, paused, visible, rateLimited, refreshHead]);
  const [tail, setTail] = useState<{
    key: string;
    snapshot: string | T | undefined;
    pages: readonly T[];
    next: string | null;
    failure?: ReadFailure;
    loading: boolean;
  }>();
  const active = useRef(path);
  const busy = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    active.current = path;
    generation.current++;
    busy.current = false;
    return () => {
      active.current = null;
    };
  }, [path]);
  // If a refresh brings a newest page that no longer overlaps the previous
  // one, the records in between are unknown: restart from the newest page
  // rather than show a gap above the older pages already loaded.
  const previousHead = useRef<{ path: string | null; ids: Set<string> }>({
    path: null,
    ids: new Set(),
  });
  useEffect(() => {
    const records = first.data?._embedded.records as
      | { id?: unknown; paging_token?: unknown }[]
      | undefined;
    if (!records) return;
    const ids = new Set(
      records.map((record) => String(record.paging_token ?? record.id ?? "")),
    );
    const before = previousHead.current;
    previousHead.current = { path, ids };
    if (before.path !== path || !before.ids.size) return;
    if (![...ids].some((id) => before.ids.has(id))) {
      generation.current++;
      busy.current = false;
      setTail(undefined);
    }
  }, [first.data, path]);
  // Unidentified snapshots may keep their pages during a failed or pending
  // refresh, but cannot carry those pages over to a new response.
  const snapshot = snapshotKey && first.data ? snapshotKey(first.data) ?? first.data : undefined;
  const state = tail?.key === path && tail.snapshot === snapshot ? tail : undefined;
  if (tail?.key === path && !state) setTail(undefined);
  const pages = state?.pages;
  const loadError = state?.failure?.message;
  const loadRateLimited = state?.failure?.status === 429;
  const next = state
    ? state.next
    : first.data && path
      ? nextRecordPath(path, first.data)
      : null;
  const data = useMemo(
    () =>
      first.data
        ? ({
            ...first.data,
            _embedded: {
              ...first.data._embedded,
              records: mergeRecordPages([
                first.data._embedded.records,
                ...(pages ?? []).map((page) => page._embedded.records),
              ]),
            },
          } as T)
        : undefined,
    [first.data, pages],
  );
  const loadMore = useCallback(async () => {
    if (!path || !next || busy.current || (snapshotKey && first.refreshing)) return;
    const requestGeneration = generation.current;
    const loadedPages = pages ?? [];
    busy.current = true;
    setTail({
      key: path,
      snapshot,
      pages: loadedPages,
      next,
      loading: true,
    });
    try {
      const page = await read(next, !!loadError);
      if (active.current !== path || generation.current !== requestGeneration)
        return;
      if (data && validateNext) validateNext(data, page);
      setTail({
        key: path,
        snapshot,
        pages: [...loadedPages, page],
        next: nextRecordPath(next, page),
        loading: false,
      });
    } catch (error) {
      if (active.current === path && generation.current === requestGeneration)
        setTail({
          key: path,
          snapshot,
          pages: loadedPages,
          next,
          failure: readFailure(error),
          loading: false,
        });
    } finally {
      if (active.current === path && generation.current === requestGeneration)
        busy.current = false;
    }
  }, [path, next, read, validateNext, data, snapshotKey, first.refreshing, pages, snapshot, loadError]);
  const resetContinuation = useCallback(() => {
    generation.current++;
    busy.current = false;
    if (snapshotKey) {
      setTail(previous => previous?.loading ? { ...previous, loading: false } : previous);
    } else {
      setTail(undefined);
    }
  }, [snapshotKey]);
  const retry = useCallback(() => {
    resetContinuation();
    retryHead();
  }, [resetContinuation, retryHead]);
  const refresh = useCallback(() => {
    if (refreshHead()) resetContinuation();
  }, [refreshHead, resetContinuation]);
  useRateLimitRecovery(loadRateLimited, () => { void loadMore(); });
  return {
    ...first,
    retry,
    refresh,
    data,
    continuationPages: pages,
    continuationKey: path + ":" + (typeof snapshot === "string" ? snapshot : first.updatedAt),
    hasMore: !!next,
    loadingMore: state?.loading ?? false,
    loadError,
    loadRateLimited,
    loadMore,
  };
}
