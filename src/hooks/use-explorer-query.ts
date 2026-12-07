"use client";
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { orionJsonObservation } from "@/lib/stellar";
import { httpReadOutcome, readFailure, type ReadFailure } from "@/lib/orion-error";
import { createSingleFlight } from "@/lib/request-control";
import { browserMonitoringPage, reportOrionRead, reportQueryImpact } from "@/lib/browser-monitoring";
import { slowQueryDurationMs } from "@/lib/browser-monitoring-location";
import { useExplorerPaused } from "./explorer-pause-context";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
type DecodeObservation<T> = (value: unknown, startedAt: number) => T;
type QuerySettlement<T> = {
  key: string;
  revision: number;
  rateLimited: boolean;
  impactedAt?: number;
  data?: T;
  failure?: ReadFailure;
  updatedAt?: number;
};

type Kept = { value: unknown; startedAt: number; expires: number };
const cache = new Map<string, Kept>();
/** Keeps an answer for its path, among at most 120. */
function keep(path: string, entry: Kept) {
  cache.set(path, entry);
  if (cache.size > 120) cache.delete(cache.keys().next().value!);
  return entry;
}
const single = createSingleFlight();
export function cachedRead<T>(
  path: string,
  force = false,
  decode?: DecodeObservation<T>,
): Promise<T> {
  const sourcePage = decode ? browserMonitoringPage() : null;
  const old = cache.get(path);
  const read = !force && old && old.expires > Date.now()
    ? Promise.resolve(old)
    : single(path, async () => {
        const observation = await orionJsonObservation(path);
        return keep(path, { ...observation, expires: Date.now() + 60000 });
      });
  return read.then((entry) => {
    if (!decode) return entry.value as T;
    try {
      return decode(entry.value, entry.startedAt);
    } catch (error) {
      // Another reader may already have replaced this response.
      if (cache.get(path) === entry) {
        cache.delete(path);
        reportOrionRead(path, "invalid_payload", { status: 200 }, sourcePage);
      }
      throw error;
    }
  });
}
/**
 * The answer the server put in the page for `path`, decoded as a read of it would be. In the browser
 * it is also kept for the path's other readers. Undefined when there is none or it does not decode.
 */
export function seededRead<T>(path: string | null, value: unknown, decode: DecodeObservation<T>): T | undefined {
  if (!path || value === undefined) return;
  const startedAt = Date.now();
  try {
    const data = decode(value, startedAt);
    if (typeof window !== "undefined" && !cache.has(path)) keep(path, { value, startedAt, expires: startedAt + 60000 });
    return data;
  } catch {
    // The reader asks Orion itself, and reports what it finds.
  }
}
export function useExplorerQuery<T>(
  key: string | null,
  loader: (fresh: boolean) => Promise<T>,
  /** `initial` is the key's answer when the page arrived with it: it is shown at once and not read again on mount. */
  options?: { refreshInterval?: number; paused?: boolean; initial?: T },
) {
  const refreshInterval = options?.refreshInterval ?? 60000;
  const paused = useExplorerPaused() || options?.paused === true;
  const [revision, retry] = useReducer((v) => v + 1, 0);
  const retryKey = useRef<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [seed] = useState<QuerySettlement<T> | undefined>(() =>
    key && options?.initial !== undefined ? { key, revision: 0, rateLimited: false, data: options.initial } : undefined);
  const [state, setState] = useState(seed);
  const settled = useRef<QuerySettlement<T> | null>(seed ?? null);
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
    // Some composite keys start with a service path but append raw colon metadata.
    const reportPath = /^\/(?!\/)[^:]*$/.test(key) ? key : null;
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
    const accept = (result: QuerySettlement<T>) => {
      settled.current = result;
      setState(result);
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
      const sourcePage = reportPath ? browserMonitoringPage() : null;
      const startedAt = sourcePage ? performance.now() : 0;
      return loader(fresh)
        .then((data) => {
          if (!active) return;
          const previous = settled.current;
          accept({ key, revision, data, rateLimited: false, updatedAt: Date.now() });
          if (reportPath && sourcePage && !document.hidden && navigator.onLine) {
            const finishedAt = performance.now();
            if (previous?.key === key && previous.impactedAt !== undefined) {
              reportQueryImpact(reportPath, "recovered", { duration: finishedAt - previous.impactedAt }, sourcePage);
            }
            const duration = finishedAt - startedAt;
            if (duration >= slowQueryDurationMs) reportQueryImpact(reportPath, "slow", { duration }, sourcePage);
          }
        })
        .catch((e) => {
          if (!active) return;
          const failure = readFailure(e);
          const { status } = failure;
          const previous = settled.current?.key === key ? settled.current : null;
          const shouldReport = reportPath && sourcePage && !document.hidden && navigator.onLine
            && (status === undefined || httpReadOutcome(status))
            && !(e instanceof Error && e.name === "AbortError");
          const failedAt = shouldReport ? performance.now() : undefined;
          accept({
            ...previous,
            key,
            revision,
            failure,
            rateLimited: status === 429,
            impactedAt: previous?.impactedAt ?? failedAt,
          });
          if (reportPath && sourcePage && failedAt !== undefined) {
            reportQueryImpact(reportPath, previous?.data != null ? "stale" : "blocked", {
              status, duration: failedAt - startedAt,
            }, sourcePage);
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
    // The answer the page arrived with stands until its own interval, a retry or a signal asks again.
    if (seed && seed === currentSettlement()) {
      started = true;
      schedule();
    } else void update();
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
  }, [key, loader, paused, revision, seed]);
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
