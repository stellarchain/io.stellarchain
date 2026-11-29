"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { stellar } from "@/lib/stellar";
import { readFailure, readableError, type ReadFailure } from "@/lib/orion-error";
import { cachedRead } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import type { Collection } from "@/lib/explorer-discovery";
import { activityOperationsPath, mergeAccountOperations } from "@/lib/account-activity";
import { nextRecordPath } from "@/lib/infinite-records";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";

interface OperationPage extends Collection<EvidenceOperation> {
  has_more?: boolean;
  coverage?: { complete?: boolean };
}
interface History {
  account: string;
  rows: EvidenceOperation[];
  hasMore: boolean;
  sourceComplete: boolean;
  observedAt: number;
  oldest: number | null;
  nextPath: string | null;
}
function mergeHistory(account: string, path: string, page: OperationPage, previous?: History): History {
  const nextPath = nextRecordPath(path, page);
  const continuationValid = !(page.has_more ?? page._embedded.records.length === 200) || nextPath !== null;
  const oldest = page._embedded.records.reduce<number | null>((value, row) => {
    const timestamp = Date.parse(String(row.created_at));
    return Number.isFinite(timestamp) ? Math.min(value ?? timestamp, timestamp) : value;
  }, previous?.oldest ?? null);
  return {
    account, nextPath, oldest, hasMore: nextPath !== null,
    rows: mergeAccountOperations([...(previous ? [previous.rows] : []), page._embedded.records], Number.POSITIVE_INFINITY),
    sourceComplete: page.coverage?.complete === true && continuationValid && (!previous || previous.sourceComplete),
    observedAt: previous?.observedAt ?? Date.now(),
  };
}
export function useAccountActivity(
  id: string,
  initialCursor = "",
  enabled = true,
  day = "",
  throughLedger = "",
) {
  const paused = useExplorerPaused();
  const visible = usePageVisible();
  const live = enabled && visible && !paused && !initialCursor && !day;
  const [history, setHistory] = useState<History>();
  const [failure, setFailure] = useState<{ key: string; read: ReadFailure }>();
  const [pending, setPending] = useState(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const pendingIds = useRef(new Set<string>());
  let initialPath: string | null = null, parameterError: string | undefined;
  try { initialPath = activityOperationsPath(id, initialCursor, day, throughLedger); }
  catch (e) { parameterError = readableError(e); }
  const key = id + ":" + initialCursor + ":" + day + ":" + throughLedger;
  const read = failure?.key === key ? failure.read : undefined;
  const error = read?.message;
  const rateLimited = read?.status === 429;
  const busy = busyKey === key;
  const activeKey = useRef(key);
  const activeRequest = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const state = history?.account === key ? history : undefined;
  const hasState = !!state;
  useEffect(() => {
    activeKey.current = key;
    return () => {
      activeKey.current = "";
    };
  }, [key]);
  useEffect(() => {
    if (!enabled || !visible || hasState || !initialPath) return;
    let active = true;
    void cachedRead<OperationPage>(initialPath)
      .then((page) => {
        if (!active) return;
        setHistory(mergeHistory(key, initialPath!, page));
        setFailure(undefined);
      })
      .catch((e) => {
        if (active) setFailure({ key, read: readFailure(e) });
      });
    return () => {
      active = false;
    };
  }, [key, initialPath, enabled, visible, hasState]);
  const front = state?.rows[0]?.id;
  useEffect(() => {
    if (!live || !front) return;
    let active = true;
    const stop = stellar
      .operations()
      .forAccount(id)
      .includeFailed(true)
      .cursor(front)
      .stream({
        onmessage: (record) => {
          if (active && !document.hidden && record.id !== front && pendingIds.current.size < 201)
            pendingIds.current.add(record.id);
        },
        onerror: () => {
          /* The SDK reconnects; the existing history remains readable. */
        },
      });
    const timer = setInterval(() => setPending(pendingIds.current.size), 1000);
    return () => {
      active = false;
      stop();
      clearInterval(timer);
    };
  }, [id, front, live]);
  const load = useCallback(
    (older: boolean): Promise<void> => {
      if (activeRequest.current?.key === key) return activeRequest.current.promise;
      const path = older ? state?.nextPath : initialPath;
      if (!path) return Promise.resolve();
      const requestKey = key;
      const request = { key, promise: Promise.resolve() };
      activeRequest.current = request;
      setBusyKey(key);
      request.promise = (async () => {
      try {
        const page = await cachedRead<OperationPage>(
          path,
          !older,
        );
        if (activeKey.current !== requestKey) return;
        setHistory((previous) => mergeHistory(key, path, page, older && previous?.account === key ? previous : undefined));
        if (!older) {
          pendingIds.current.clear();
          setPending(0);
        }
        setFailure(undefined);
      } catch (e) {
        if (activeKey.current === requestKey) setFailure({ key, read: readFailure(e) });
      } finally {
        if (activeRequest.current === request) activeRequest.current = null;
        if (activeKey.current === requestKey) setBusyKey(null);
      }
      })();
      return request.promise;
    },
    [key, initialPath, state?.nextPath],
  );
  const refresh = useCallback(() => load(false), [load]);
  const loadOlder = useCallback(() => load(true), [load]);
  const retry = useCallback(() => load(!!state), [load, state]);
  useRateLimitRecovery(rateLimited, () => { void retry(); });
  return {
    ...state,
    live,
    error: parameterError ?? error,
    rateLimited,
    busy,
    loading: enabled && !!initialPath && !state && !error,
    pending: !initialCursor && !day ? pending : 0,
    atHead: !initialCursor && !day,
    refresh,
    loadOlder,
    retry,
  };
}
