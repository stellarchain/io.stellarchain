"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import type { Collection } from "@/lib/explorer-discovery";
import { bridgeLiveHead, mergeRecordPages, nextRecordPath, recordRequestCursor, streamPath } from "@/lib/infinite-records";
import { useExplorerPaused } from "./explorer-pause-context";
import { readFailure, type ReadFailure } from "@/lib/orion-error";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";
import { scopedExplorerPath } from "@/lib/network-epoch-client";

/** How often live lists re-read their newest page. */
const LIVE_INTERVAL = 10000;

function hasRecordIdentity(data: string): boolean {
  try {
    const value: unknown = JSON.parse(data);
    return value !== null && typeof value === "object" && "id" in value
      && typeof value.id === "string" && value.id.trim() !== "";
  } catch {
    return false;
  }
}

export function useInfiniteExplorerRead<T extends Collection<unknown>>(
  path: string | null,
  options?: {
    /** Reader for one page; `fresh` asks it to bypass the read cache. */
    read?: (path: string, fresh?: boolean) => Promise<T>;
    /** Synchronously check a continuation against the window that will admit it. */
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
    /** Pause passive head updates while an active snapshot remains browsable. */
    pauseLive?: boolean;
    /** Retain older pages across live refreshes of finalized records with decimal cursors. */
    keepLiveTail?: boolean;
    /** Use a finalized order field when paging tokens are opaque or absent. */
    orderingValue?: (record: unknown) => unknown;
    /** Identify a retained row when its transport cursor is a separate value. */
    recordKey?: (record: unknown) => string;
    /** A live head can retain opaque history only when its effective continuation still agrees. */
    matchLiveContinuation?: boolean;
    /** Preserve admitted continuations until a reader adopts a disjoint live head. */
    holdLoadedWindow?: boolean;
    /** Keep a paged mutable window until the user adopts an incompatible live head. */
    sameLiveWindow?: (before: T, incoming: T) => boolean;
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
    snapshotKey = options?.snapshotKey,
    recordKey = options?.recordKey;
  const live =
    options?.live === false
      ? 0
      : (options?.live ??
        (path && /[?&]order=desc/.test(path) && !/[?&]cursor=/.test(path)
          ? LIVE_INTERVAL
          : 0));
  const sameLiveWindow = options?.sameLiveWindow;
  const holdLoadedWindow = options?.holdLoadedWindow === true;
  const keepLiveTail = !!live && !snapshotKey && (options?.keepLiveTail === true || !!sameLiveWindow);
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
  const pauseLive = options?.pauseLive === true;
  const paused = useExplorerPaused() || pauseLive;
  const visible = usePageVisible();
  const [streaming, setStreaming] = useState<string | null>(null);
  const first = useExplorerQuery<T>(path, loader, {
    refreshInterval: live && streaming === path ? Math.max(live, 60000) : live,
    paused: pauseLive,
  });
  const { refresh: refreshHead, retry: retryHead, rateLimited } = first;
  useEffect(() => {
    if (!options?.stream || !live || !path || paused || !visible || rateLimited || typeof EventSource === "undefined") return;
    const source = new EventSource(scopedExplorerPath("/api/orion" + streamPath(path)));
    let timer: ReturnType<typeof setTimeout> | null = null,
      hasDelivered = false,
      delivering = false;
    source.onerror = () => {
      if (delivering) {
        delivering = false;
        setStreaming(null);
      }
      // A stream that ends before delivering any record is not live: stop
      // reconnecting and leave updates to polling.
      if (!hasDelivered) source.close();
    };
    source.onmessage = (event) => {
      // A hello greeting or control payload does not prove record delivery.
      if (!hasRecordIdentity(event.data)) return;
      if (!delivering) {
        hasDelivered = true;
        delivering = true;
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
  type ContinuationRequest = { head: T; key: string };
  const [tail, setTail] = useState<{
    key: string;
    snapshot: string | T | undefined;
    bridge: T[];
    pages: readonly T[];
    visited: ReadonlySet<string | null>;
    next: string | null;
    failure?: ReadFailure;
    request?: ContinuationRequest;
    received?: T;
  }>();
  const [tailPath, setTailPath] = useState(path);
  if (tailPath !== path) {
    setTailPath(path);
    if (tail && path && tail.key !== path) setTail(undefined);
    else if (tail?.request) setTail({ ...tail, request: undefined, received: undefined });
  }
  const [settledHead, setSettledHead] = useState<{
    key: string;
    page: T;
    observed: T;
    continuationRevision: number;
    canAdoptLatest?: boolean;
  }>();
  const active = useRef(path);
  const busy = useRef<ContinuationRequest | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    active.current = path;
    generation.current++;
    busy.current = null;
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
    if (keepLiveTail) return;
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
      busy.current = null;
      setTail(undefined);
    }
  }, [first.data, keepLiveTail, path]);
  // Unidentified snapshots may keep their pages during a failed or pending
  // refresh, but cannot carry those pages over to a new response.
  const snapshot = snapshotKey && first.data ? snapshotKey(first.data) ?? first.data : undefined;
  const incoming = first.data;
  let state = tail?.key === path && tail.snapshot === snapshot ? tail : undefined;
  if (tail?.key === path && !state) setTail(undefined);
  const previous = keepLiveTail && settledHead?.key === path ? settledHead : undefined;
  let head = previous?.page ?? incoming;
  if (keepLiveTail && path && incoming && previous?.observed !== incoming) {
    // Before paging, keep the last full head when a short read cannot fill
    // its window. Once paging starts, the bridge can prove the missing rows.
    let bridge = previous
      ? sameLiveWindow
        ? state && !sameLiveWindow(previous.page, incoming) ? "stale" : []
        : bridgeLiveHead(previous.page, incoming, state?.bridge ?? [], {
          path: options?.matchLiveContinuation ? path : undefined,
          pages: state?.pages, keepWidth: !state, orderingValue: options?.orderingValue, recordKey,
        })
      : null;
    const canAdoptLatest = holdLoadedWindow && !!previous && !!state && bridge === null;
    if (canAdoptLatest) bridge = "stale";
    head = bridge === "stale" && previous ? previous.page : incoming;
    // A proved head can advance without changing the continuation the footer owns.
    const continuationRevision = previous ? previous.continuationRevision + (bridge === null ? 1 : 0) : 0;
    setSettledHead({ key: path, page: head, observed: incoming, continuationRevision, canAdoptLatest });
    if (state && bridge !== "stale") {
      state = bridge === null ? undefined : { ...state, bridge };
      setTail(state);
    }
  } else if (settledHead && (!keepLiveTail || settledHead.key !== path)) {
    setSettledHead(undefined);
  }
  const pages = state?.pages;
  const bridge = state?.bridge;
  const visited = state?.visited;
  const activeRequest = state?.request;
  useEffect(() => {
    // An unproved bridge discards the old continuation even when its HTTP
    // request is still pending. Its result must not own the new window.
    const request = busy.current;
    if (keepLiveTail && request?.key === path && request.head !== incoming && request !== activeRequest) busy.current = null;
  }, [activeRequest, incoming, keepLiveTail, path]);
  const loadError = state?.failure?.message;
  const loadRateLimited = state?.failure?.status === 429;
  const next = state
    ? state.next
    : head && path
      ? nextRecordPath(path, head)
      : null;
  const data = useMemo(
    () =>
      head
        ? ({
            ...head,
            _embedded: {
              ...head._embedded,
              records: mergeRecordPages([
                head._embedded.records,
                ...(bridge ?? []).map((page) => page._embedded.records),
                ...(pages ?? []).map((page) => page._embedded.records),
              ], recordKey),
            },
          } as T)
        : undefined,
    [head, bridge, pages, recordKey],
  );
  // Derive the next window with its head and candidate together, even when both reads settle in one render.
  if (state?.request && state.received && state.next && data) {
    const page = state.received;
    const settled = { ...state, received: undefined, request: undefined };
    try {
      validateNext?.(data, page);
      const following = nextRecordPath(state.next, page);
      if (following && state.visited.has(recordRequestCursor(following))) {
        throw Error("The source repeated an earlier cursor. Retry to request the same page.");
      }
      setTail({
        ...settled,
        pages: [...state.pages, page],
        visited: new Set(state.visited).add(recordRequestCursor(state.next)),
        next: following,
      });
    } catch (error) {
      setTail({ ...settled, failure: { message: error instanceof Error ? error.message : "The request could not be completed. Please try again." } });
    }
  }
  const coveragePages = useMemo(() => bridge?.length ? [...bridge, ...(pages ?? [])] : pages, [bridge, pages]);
  const loadMore = useCallback(async () => {
    if (!path || !next || !head || !incoming || (snapshotKey && first.refreshing)) return;
    if (activeRequest || (busy.current?.key === path && busy.current.head === incoming)) return;
    const requestGeneration = generation.current;
    const request = { head: incoming, key: path };
    const cursorHistory = visited ?? new Set([recordRequestCursor(path)]);
    busy.current = request;
    setTail({
      key: path,
      snapshot,
      bridge: bridge ?? [],
      pages: pages ?? [],
      visited: cursorHistory,
      next,
      request,
    });
    try {
      // A prior window may have dropped a response that still reached the browser cache.
      const page = await read(next, true);
      if (busy.current !== request || active.current !== path || generation.current !== requestGeneration) return;
      setTail(current => current?.request === request ? { ...current, received: page } : current);
    } catch (error) {
      if (busy.current === request && active.current === path && generation.current === requestGeneration) {
        const failure = readFailure(error);
        setTail((current) => current?.request === request ? {
          ...current,
          failure,
          request: undefined,
        } : current);
      }
    } finally {
      if (busy.current === request) busy.current = null;
    }
  }, [path, next, head, incoming, read, snapshotKey, first.refreshing, activeRequest, bridge, pages, visited, snapshot]);
  const resetContinuation = useCallback(() => {
    generation.current++;
    busy.current = null;
    if (snapshotKey) {
      setTail(previous => previous?.request ? { ...previous, request: undefined, received: undefined } : previous);
    } else {
      setTail(undefined);
    }
    if (keepLiveTail) {
      setSettledHead(current => current?.key === path
        ? { ...current, continuationRevision: current.continuationRevision + 1 }
        : current);
    }
  }, [keepLiveTail, path, snapshotKey]);
  const retry = useCallback(() => {
    if (!holdLoadedWindow) resetContinuation();
    retryHead();
  }, [holdLoadedWindow, resetContinuation, retryHead]);
  const refresh = useCallback(() => {
    if (refreshHead() && !keepLiveTail) resetContinuation();
  }, [keepLiveTail, refreshHead, resetContinuation]);
  const hasLatest = (!!sameLiveWindow || previous?.canAdoptLatest === true) && !!incoming && head !== incoming;
  const showLatest = useCallback(() => {
    if (!path || !hasLatest || !incoming) return;
    resetContinuation();
    setSettledHead(current => current?.key === path
      ? { ...current, page: incoming, observed: incoming, canAdoptLatest: false }
      : current);
  }, [path, hasLatest, incoming, resetContinuation]);
  useRateLimitRecovery(loadRateLimited, () => { void loadMore(); });
  return {
    ...first,
    stale: first.stale || (keepLiveTail && head !== incoming),
    retry,
    retryHead,
    refresh,
    hasLatest,
    showLatest,
    data,
    continuationPages: coveragePages,
    continuationPageCount: pages?.length ?? 0,
    continuationKey: path + ":" + (keepLiveTail
      ? previous?.continuationRevision ?? 0
      : (typeof snapshot === "string" ? snapshot : first.updatedAt)),
    hasMore: !!next,
    loadingMore: !!activeRequest,
    loadError,
    loadRateLimited,
    loadMore,
  };
}
