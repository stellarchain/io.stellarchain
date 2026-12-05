"use client";
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { orionJsonObservation } from "@/lib/stellar";
import { readFailure, type ReadFailure } from "@/lib/orion-error";
import { createSingleFlight } from "@/lib/request-control";
import { reportOrionRead } from "@/lib/browser-monitoring";
import { useExplorerPaused } from "./explorer-pause-context";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
type DecodeObservation<T> = (value: unknown, startedAt: number) => T;
const cache = new Map<string, { value: unknown; startedAt: number; expires: number }>();
const single = createSingleFlight();
export function cachedRead<T>(
  path: string,
  force = false,
  decode?: DecodeObservation<T>,
): Promise<T> {
  const old = cache.get(path);
  const read = !force && old && old.expires > Date.now()
    ? Promise.resolve(old)
    : single(path, async () => {
        const observation = await orionJsonObservation(path);
        const entry = { ...observation, expires: Date.now() + 60000 };
        cache.set(path, entry);
        if (cache.size > 120) cache.delete(cache.keys().next().value!);
        return entry;
      });
  return read.then((entry) => {
    if (!decode) return entry.value as T;
    try {
      return decode(entry.value, entry.startedAt);
    } catch (error) {
      // Another reader may already have replaced this response.
      if (cache.get(path) === entry) {
        cache.delete(path);
        reportOrionRead(path, "invalid_payload", { status: 200 });
      }
      throw error;
    }
  });
}
export function useExplorerQuery<T>(
  key: string | null,
  loader: (fresh: boolean) => Promise<T>,
  options?: { refreshInterval?: number; paused?: boolean },
) {
  const refreshInterval = options?.refreshInterval ?? 60000;
  const paused = useExplorerPaused() || options?.paused === true;
  const [revision, retry] = useReducer((v) => v + 1, 0);
  const retryKey = useRef<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [state, setState] = useState<{
    key: string;
    data?: T;
    failure?: ReadFailure;
    updatedAt?: number;
  }>();
  const settled = useRef<{ key: string; revision: number; rateLimited: boolean } | null>(null);
  const polling = useRef<{ interval: number; reschedule?: () => void }>({ interval: refreshInterval });
  useEffect(() => {
    // A stream can change the fallback cadence without invalidating the current read.
    polling.current.interval = refreshInterval;
    polling.current.reschedule?.();
  }, [refreshInterval]);
  useEffect(() => {
    // Release the cooldown when this reader changes keys, including when hidden
    // by a section switch. Keep the settlement for the existing pause behavior.
    const previous = settled.current;
    if (previous?.rateLimited && previous.key !== key) {
      settled.current = { ...previous, rateLimited: false };
    }
    if (!key) return;
    const poll = polling.current;
    let active = true;
    let inFlight = false;
    let started = false;
    let offline = !navigator.onLine;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const currentSettlement = () => {
      const result = settled.current;
      return result?.key === key && result.revision === revision ? result : null;
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      const interval = poll.interval;
      if (active && !inFlight && !paused && interval > 0 && !document.hidden && navigator.onLine && !currentSettlement()?.rateLimited)
        timer = setTimeout(() => void update(), interval);
    };
    const update = () => {
      if (!active || inFlight || document.hidden || !navigator.onLine) return;
      // A new query still gets its initial snapshot. A settled paused or
      // rate-limited query can be retried explicitly through a new revision.
      const result = currentSettlement();
      if (result && (paused || result.rateLimited)) return;
      started = true;
      inFlight = true;
      setPendingKey(key);
      // A composite loader can read several cache keys. Forward the retry
      // so it can bypass the browser cache for each page it requests.
      const fresh = retryKey.current === key;
      retryKey.current = null;
      return loader(fresh)
        .then((data) => {
          if (active) {
            settled.current = { key, revision, rateLimited: false };
            setState({ key, data, updatedAt: Date.now() });
          }
        })
        .catch((e) => {
          if (active) {
            const failure = readFailure(e);
            settled.current = { key, revision, rateLimited: failure.status === 429 };
            setState((previous) => ({
              ...(previous?.key === key ? previous : {}),
              key,
              failure,
            }));
          }
        }).finally(() => {
          inFlight = false;
          if (active) setPendingKey(null);
          schedule();
        });
    };
    const visibility = () => {
      if (document.hidden) {
        if (timer) clearTimeout(timer);
      } else if (!started || (!paused && poll.interval > 0)) {
        void update();
      }
    };
    const connectivity = () => {
      if (!navigator.onLine) {
        offline = true;
        clearTimeout(timer);
      } else if (offline) {
        offline = false;
        visibility();
      }
    };
    poll.reschedule = schedule;
    void update();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("offline", connectivity);
    window.addEventListener("online", connectivity);
    return () => {
      active = false;
      poll.reschedule = undefined;
      if (timer) clearTimeout(timer);
      setPendingKey((pending) => pending === key ? null : pending);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("offline", connectivity);
      window.removeEventListener("online", connectivity);
    };
  }, [key, loader, paused, revision]);
  const retryRead = useCallback(() => {
    if (key) {
      cache.delete(key);
      retryKey.current = key;
    }
    retry();
  }, [key]);
  // Background signals cannot bypass the query's pause or cooldown.
  const refresh = useCallback(() => {
    const result = settled.current;
    if (!key || paused || document.hidden || !navigator.onLine || (result?.key === key && result.rateLimited)) return false;
    retryRead();
    return true;
  }, [key, paused, retryRead]);
  const failure = state?.key === key ? state.failure : undefined;
  const rateLimited = failure?.status === 429;
  useRateLimitRecovery(rateLimited, retryRead);
  return {
    data: state?.key === key ? state.data : undefined,
    error: failure?.message,
    rateLimited,
    updatedAt: state?.key === key ? state.updatedAt : undefined,
    stale: !!(state?.key === key && state.data && failure?.message),
    loading: !!key && state?.key !== key,
    refreshing: !!key && pendingKey === key,
    retry: retryRead,
    refresh,
  };
}
export function useExplorerRead<T>(path: string | null, options?: { refreshInterval?: number; decode?: DecodeObservation<T> }) {
  const decode = options?.decode;
  const loader = useCallback(() => cachedRead<T>(path!, false, decode), [path, decode]);
  return useExplorerQuery(path, loader, options);
}
