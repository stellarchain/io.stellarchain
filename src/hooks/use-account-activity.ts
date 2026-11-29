"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { stellar } from "@/lib/stellar";
import { readFailure, readableError, type ReadFailure } from "@/lib/orion-error";
import { cachedRead } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import type { Collection } from "@/lib/explorer-discovery";
import { ACCOUNT_ACTIVITY_PAGE_SIZE, activityOperationsPath, mergeAccountOperations } from "@/lib/account-activity";
import { nextRecordPath } from "@/lib/infinite-records";
import { ORION_LIVE_HEAD_CACHE_MS } from "@/lib/request-control";
import { uint64Decimal } from "@/lib/stellar-model";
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
interface StagedHead {
  attempts: Map<string, number>;
  readyAt: number;
}
const MAX_STAGED_IDS = ACCOUNT_ACTIVITY_PAGE_SIZE + 1;
const HEAD_ATTEMPTS = 2;
const MAX_STAGED_WINDOW_ROWS = ACCOUNT_ACTIVITY_PAGE_SIZE * 2; // The head plus up to one page of overlap.

function stageOperation(attempts: StagedHead["attempts"], id: string) {
  const exact = uint64Decimal(id);
  if (!exact || exact !== id || attempts.has(id)) return;
  if (attempts.size === MAX_STAGED_IDS) {
    // Keep the newest exact IDs so a burst can overlap the next bounded head page.
    let oldest = id;
    for (const candidate of attempts.keys()) {
      if (candidate.length < oldest.length || (candidate.length === oldest.length && candidate < oldest))
        oldest = candidate;
    }
    if (oldest === id) return;
    attempts.delete(oldest);
  }
  attempts.set(id, 0);
}

function readyHeadCount(staged: StagedHead) {
  if (Date.now() < staged.readyAt) return 0;
  let ready = 0;
  for (const count of staged.attempts.values()) if (count < HEAD_ATTEMPTS) ready++;
  return ready;
}

function mergeHistory(account: string, path: string, page: OperationPage, previous?: History): History {
  const nextPath = nextRecordPath(path, page);
  const continuationValid = !(page.has_more ?? page._embedded.records.length === ACCOUNT_ACTIVITY_PAGE_SIZE) || nextPath !== null;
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

function retainStagedWindow(current: History, path: string, page: OperationPage, automatic: boolean): History | "stale" | null {
  const incoming = page._embedded.records;
  let last: bigint | undefined;
  for (const { id } of incoming) {
    const exact = uint64Decimal(id);
    if (!exact || exact !== id) return "stale";
    const cursor = BigInt(exact);
    if (last !== undefined && cursor >= last) return "stale";
    last = cursor;
  }
  if (last === undefined) return current;

  if (!current.rows.length) return null;
  const priorId = current.rows[0].id;
  if (!priorId || uint64Decimal(priorId) !== priorId) return "stale";
  const overlap = incoming.findIndex(row => row.id === priorId);
  if (overlap < 0) {
    const fullHead = incoming.length === ACCOUNT_ACTIVITY_PAGE_SIZE;
    return last > BigInt(priorId) && (fullHead || !automatic) ? null : "stale";
  }

  // The incoming suffix must match the known window before reusing its older cursor.
  const commonLength = Math.min(current.rows.length, incoming.length - overlap);
  for (let index = 0; index < commonLength; index++) {
    if (incoming[overlap + index].id !== current.rows[index].id) return "stale";
  }
  if (incoming.length - overlap > current.rows.length) return mergeHistory(current.account, path, page);
  if (overlap === 0) return current;
  if (overlap + current.rows.length > MAX_STAGED_WINDOW_ROWS) return mergeHistory(current.account, path, page);
  return {
    ...current,
    rows: mergeAccountOperations([incoming, current.rows], Number.POSITIVE_INFINITY),
    sourceComplete: current.sourceComplete && page.coverage?.complete === true,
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
  const staged = useRef<StagedHead>({ attempts: new Map(), readyAt: 0 });
  let initialPath: string | null = null, parameterError: string | undefined;
  try { initialPath = activityOperationsPath(id, initialCursor, day, throughLedger); }
  catch (e) { parameterError = readableError(e); }
  const currentFailure = failure?.scope === scope ? failure : undefined;
  const error = currentFailure?.read.message;
  const rateLimited = currentFailure?.read.status === 429;
  const atHead = !initialCursor && !day;
  const live = enabled && visible && !paused && atHead && !rateLimited;
  const busy = busyScope === scope;
  const activeScope = useRef<ActivityScope | null>(null);
  const activeRequest = useRef<{ scope: ActivityScope; target: PageTarget; promise: Promise<void> } | null>(null);
  const notifyStagedHead = useRef(onStagedHeadApplied);
  const state = history?.account === key ? history : undefined;
  const hasState = !!state;
  useEffect(() => {
    notifyStagedHead.current = onStagedHeadApplied;
  }, [onStagedHeadApplied]);
  const settleHead = useCallback((page?: OperationPage) => {
    const pending = staged.current;
    if (!pending.attempts.size) return;
    let applied = false;
    for (const row of page?._embedded.records ?? []) {
      if (pending.attempts.delete(row.id)) applied = true;
    }
    pending.readyAt = pending.attempts.size ? Date.now() + ORION_LIVE_HEAD_CACHE_MS : 0;
    setPending(0);
    if (applied) notifyStagedHead.current?.();
  }, []);
  useEffect(() => {
    activeScope.current = scope;
    if (scope.enabled && atHead) {
      const { attempts } = staged.current;
      for (const id of attempts.keys()) attempts.set(id, 0);
    }
    return () => {
      activeScope.current = null;
    };
  }, [scope, atHead]);
  useEffect(() => {
    const path = initialPath;
    if (!scope.enabled || !visible || hasState || !path || rateLimited) return;
    let active = true;
    void cachedRead<OperationPage>(path)
      .then((page) => {
        if (!active) return;
        setHistory(mergeHistory(scope.key, path, page));
        setFailure(undefined);
        if (atHead) settleHead(page);
      })
      .catch((e) => {
        if (!active) return;
        setFailure({ scope, read: readFailure(e), target: "head" });
        if (atHead) settleHead();
      });
    return () => {
      active = false;
    };
  }, [scope, initialPath, visible, hasState, rateLimited, atHead, settleHead]);
  const front = state?.rows[0]?.id;
  useEffect(() => {
    if (!live || (!front && !staged.current.attempts.size)) return;
    let active = true;
    const stop = front ? stellar
      .operations()
      .forAccount(id)
      .includeFailed(true)
      .cursor(front)
      .stream({
        onmessage: (record) => {
          if (active && !document.hidden && record.id !== front)
            stageOperation(staged.current.attempts, record.id);
        },
        onerror: () => {
          /* The SDK reconnects; the existing history remains readable. */
        },
      }) : undefined;
    const timer = setInterval(() => setPending(readyHeadCount(staged.current)), 1000);
    return () => {
      active = false;
      stop?.();
      clearInterval(timer);
    };
  }, [id, front, live]);
  const load = useCallback(
    (target: PageTarget, automatic = false): Promise<void> => {
      if (!scope.enabled || activeScope.current !== scope) return Promise.resolve();
      const inFlight = activeRequest.current;
      if (inFlight?.scope === scope) return inFlight.target === target ? inFlight.promise : Promise.resolve();
      const older = target === "older";
      const path = older ? state?.nextPath : initialPath;
      if (!path) return Promise.resolve();
      if (automatic) {
        const pending = staged.current;
        if (!readyHeadCount(pending)) return Promise.resolve();
        // Charge only IDs known at dispatch. Later announcements keep their own attempts.
        for (const [id, count] of pending.attempts) {
          if (count < HEAD_ATTEMPTS) pending.attempts.set(id, count + 1);
        }
      }
      const request = { scope, target, promise: Promise.resolve() };
      activeRequest.current = request;
      setBusyScope(scope);
      request.promise = (async () => {
        let settledPage: OperationPage | undefined;
        try {
          const page = await cachedRead<OperationPage>(path, !older);
          if (activeScope.current !== scope) return;
          const retained = !older && atHead && state && staged.current.attempts.size
            ? retainStagedWindow(state, path, page, automatic) : null;
          if (retained !== "stale") {
            setHistory((previous) => retained ??
              mergeHistory(scope.key, path, page, older && previous?.account === scope.key ? previous : undefined));
            settledPage = page;
          }
          setFailure(undefined);
        } catch (e) {
          if (activeScope.current === scope) setFailure({ scope, read: readFailure(e), target });
        } finally {
          if (activeRequest.current === request) activeRequest.current = null;
          if (activeScope.current === scope) {
            setBusyScope(null);
            if (!older && atHead) settleHead(settledPage);
          }
        }
      })();
      return request.promise;
    },
    [scope, initialPath, state, atHead, settleHead],
  );
  const refresh = useCallback(() => live && !document.hidden ? load("head", true) : Promise.resolve(), [live, load]);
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
    pending: atHead ? pending : 0,
    atHead,
    refresh,
    loadOlder,
    retry,
  };
}
