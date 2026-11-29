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
type PageTarget = "head" | "older";
interface ActivityScope {
  key: string;
  enabled: boolean;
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
  onStagedHeadApplied?: () => void,
) {
  const paused = useExplorerPaused();
  const visible = usePageVisible();
  const key = id + ":" + initialCursor + ":" + day + ":" + throughLedger;
  // Rows survive a section switch. Requests and recovery belong to an activation.
  const [scope, setScope] = useState<ActivityScope>({ key, enabled });
  if (scope.key !== key || scope.enabled !== enabled) setScope({ key, enabled });
  const [history, setHistory] = useState<History>();
  const [failure, setFailure] = useState<{ scope: ActivityScope; read: ReadFailure; target: PageTarget }>();
  const [pending, setPending] = useState(0);
  const [busyScope, setBusyScope] = useState<ActivityScope | null>(null);
  const pendingIds = useRef(new Set<string>());
  let initialPath: string | null = null, parameterError: string | undefined;
  try { initialPath = activityOperationsPath(id, initialCursor, day, throughLedger); }
  catch (e) { parameterError = readableError(e); }
  const currentFailure = failure?.scope === scope ? failure : undefined;
  const error = currentFailure?.read.message;
  const rateLimited = currentFailure?.read.status === 429;
  const live = enabled && visible && !paused && !initialCursor && !day && !rateLimited;
  const busy = busyScope === scope;
  const activeScope = useRef<ActivityScope | null>(null);
  const activeRequest = useRef<{ scope: ActivityScope; target: PageTarget; promise: Promise<void> } | null>(null);
  const notifyStagedHead = useRef(onStagedHeadApplied);
  const state = history?.account === key ? history : undefined;
  const hasState = !!state;
  useEffect(() => {
    notifyStagedHead.current = onStagedHeadApplied;
  }, [onStagedHeadApplied]);
  useEffect(() => {
    activeScope.current = scope;
    return () => {
      activeScope.current = null;
    };
  }, [scope]);
  useEffect(() => {
    const path = initialPath;
    if (!scope.enabled || !visible || hasState || !path || rateLimited) return;
    let active = true;
    void cachedRead<OperationPage>(path)
      .then((page) => {
        if (!active) return;
        setHistory(mergeHistory(scope.key, path, page));
        setFailure(undefined);
      })
      .catch((e) => {
        if (active) setFailure({ scope, read: readFailure(e), target: "head" });
      });
    return () => {
      active = false;
    };
  }, [scope, initialPath, visible, hasState, rateLimited]);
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
    (target: PageTarget): Promise<void> => {
      if (!scope.enabled || activeScope.current !== scope) return Promise.resolve();
      const inFlight = activeRequest.current;
      if (inFlight?.scope === scope) return inFlight.target === target ? inFlight.promise : Promise.resolve();
      const older = target === "older";
      const path = older ? state?.nextPath : initialPath;
      if (!path) return Promise.resolve();
      const request = { scope, target, promise: Promise.resolve() };
      activeRequest.current = request;
      setBusyScope(scope);
      request.promise = (async () => {
        let appliedStagedHead = false;
        try {
          const page = await cachedRead<OperationPage>(path, !older);
          if (activeScope.current !== scope) return;
          setHistory((previous) => mergeHistory(scope.key, path, page, older && previous?.account === scope.key ? previous : undefined));
          if (!older) {
            appliedStagedHead = pendingIds.current.size > 0;
            pendingIds.current.clear();
            setPending(0);
          }
          setFailure(undefined);
        } catch (e) {
          if (activeScope.current === scope) setFailure({ scope, read: readFailure(e), target });
        } finally {
          if (activeRequest.current === request) activeRequest.current = null;
          if (activeScope.current === scope) setBusyScope(null);
        }
        if (appliedStagedHead) notifyStagedHead.current?.();
      })();
      return request.promise;
    },
    [scope, initialPath, state?.nextPath],
  );
  const refresh = useCallback(() => live && !document.hidden ? load("head") : Promise.resolve(), [live, load]);
  const loadOlder = useCallback(() => load("older"), [load]);
  const retry = useCallback(() => {
    return load(currentFailure?.target ?? (hasState ? "older" : "head"));
  }, [load, currentFailure?.target, hasState]);
  useRateLimitRecovery(enabled && rateLimited, retry);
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
