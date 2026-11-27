"use client";
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { orionJson, readableError } from "@/lib/stellar";
import { createSingleFlight } from "@/lib/request-control";
import { verifiedPools } from "@/lib/pool-directory";
import {
  NOTABLE_ASSETS,
  NOTABLE_POOLS,
  type ChainAsset,
  type Collection,
  type Pool,
} from "@/lib/explorer-discovery";
import { useExplorerPaused } from "./explorer-pause-context";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
const cache = new Map<string, { value: unknown; expires: number }>();
const single = createSingleFlight();
export function cachedRead<T>(path: string, force = false): Promise<T> {
  const old = cache.get(path);
  if (!force && old && old.expires > Date.now())
    return Promise.resolve(old.value as T);
  return single(path, async () => {
    const value = await orionJson<T>(path);
    cache.set(path, { value, expires: Date.now() + 60000 });
    if (cache.size > 120) cache.delete(cache.keys().next().value!);
    return value;
  }) as Promise<T>;
}
export function useExplorerQuery<T>(
  key: string | null,
  loader: (fresh: boolean) => Promise<T>,
  options?: { refreshInterval?: number },
) {
  const refreshInterval = options?.refreshInterval ?? 60000;
  const paused = useExplorerPaused();
  const [revision, retry] = useReducer((v) => v + 1, 0);
  const retryKey = useRef<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
    updatedAt?: number;
  }>();
  const settled = useRef<{ key: string; revision: number } | null>(null);
  useEffect(() => {
    if (!key) return;
    let active = true;
    let inFlight = false;
    let started = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      if (active && !paused && refreshInterval > 0 && !document.hidden)
        timer = setTimeout(() => void update(), refreshInterval);
    };
    const update = () => {
      if (!active || inFlight || document.hidden) return;
      // Pause retains an existing snapshot or failure. A new query still gets
      // its initial snapshot, and an explicit retry advances the revision.
      if (paused && settled.current?.key === key && settled.current.revision === revision) return;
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
            settled.current = { key, revision };
            setState({ key, data, updatedAt: Date.now() });
          }
        })
        .catch((e) => {
          const error = readableError(e);
          if (active) {
            settled.current = { key, revision };
            setState((previous) => ({
              ...(previous?.key === key ? previous : {}),
              key,
              error,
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
      } else if (!started || (!paused && refreshInterval > 0)) {
        void update();
      }
    };
    void update();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      setPendingKey((pending) => pending === key ? null : pending);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [key, loader, paused, revision, refreshInterval]);
  const retryRead = useCallback(() => {
    if (key) {
      cache.delete(key);
      retryKey.current = key;
    }
    retry();
  }, [key]);
  useRateLimitRecovery(state?.key === key ? state.error : undefined, retryRead);
  return {
    data: state?.key === key ? state.data : undefined,
    error: state?.key === key ? state.error : undefined,
    updatedAt: state?.key === key ? state.updatedAt : undefined,
    stale: !!(state?.key === key && state.data && state.error),
    loading: !!key && state?.key !== key,
    refreshing: !!key && pendingKey === key,
    retry: retryRead,
  };
}
export function useExplorerRead<T>(path: string | null, options?: { refreshInterval?: number }) {
  const loader = useCallback(() => cachedRead<T>(path!), [path]);
  return useExplorerQuery(path, loader, options);
}
export async function loadNotableAssets() {
  const results = await Promise.allSettled(
    NOTABLE_ASSETS.map(
      async ([code, , issuer]) =>
        (
          await cachedRead<Collection<ChainAsset>>(
            `/assets?asset_code=${code}&asset_issuer=${issuer}&limit=1`,
          )
        )._embedded.records[0],
    ),
  );
  const records = results.flatMap((r) =>
    r.status === "fulfilled" && r.value ? [r.value] : [],
  );
  if (!records.length)
    throw new Error(
      "The asset directory could not be loaded. Please try again.",
    );
  return records;
}
export async function loadNotablePools() {
  const results = await Promise.allSettled(
    NOTABLE_POOLS.map((id) => cachedRead<Pool>(`/liquidity_pools/${id}`)),
  );
  const records = verifiedPools(results, NOTABLE_POOLS);
  if (!records.length)
    throw new Error(
      "The pool directory could not be loaded. Please try again.",
    );
  return records;
}
const WATCH_KEY = "stellarchain:watchlist:v1";
const subscribe = (callback: () => void) => {
  window.addEventListener("storage", callback);
  window.addEventListener("stellarchain-watchlist", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("stellarchain-watchlist", callback);
  };
};
const snapshot = () => {
  try {
    return localStorage.getItem(WATCH_KEY) ?? "[]";
  } catch {
    return "[]";
  }
};
const watchlistIds = (json: string): string[] => {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};
export function useWatchlist() {
  const stored = useSyncExternalStore(subscribe, snapshot, () => "[]");
  const ids = watchlistIds(stored);
  const toggle = (id: string) => {
    try {
      // Another tab's storage event may not have reached this render yet.
      const current = watchlistIds(localStorage.getItem(WATCH_KEY) ?? "[]");
      // Preserve the Add/Remove action displayed to the user, while merging
      // unrelated saved assets and making same-asset changes idempotent.
      const next = ids.includes(id)
        ? current.filter((v) => v !== id)
        : current.includes(id) ? current : [...current, id];
      localStorage.setItem(WATCH_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("stellarchain-watchlist"));
    } catch {}
  };
  return { ids, toggle };
}
