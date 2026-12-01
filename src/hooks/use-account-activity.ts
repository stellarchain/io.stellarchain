"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { streamAccountOperations } from "@/lib/stellar";
import { readFailure, readableError, type ReadFailure } from "@/lib/orion-error";
import { cachedRead } from "./use-explorer-query";
import { useExplorerPaused } from "./explorer-pause-context";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import { accountActivityHeadCoverage, accountActivityOperationPosition, accountActivityReportsGaps, isAccountActivityAnnouncement, parseAccountActivityPage, type AccountActivityOperationPage } from "@/lib/account-activity-read";
import { ACCOUNT_ACTIVITY_PAGE_SIZE, activityOperationsPath, mergeAccountOperations } from "@/lib/account-activity";
import type { LedgerRange } from "@/lib/archive-coverage";
import { nextRecordPath, recordRequestCursor } from "@/lib/infinite-records";
import { operationDetailId, parseOperationToid } from "@/lib/operation-toid";
import { ORION_LIVE_HEAD_CACHE_MS } from "@/lib/request-control";
import { uint64Decimal } from "@/lib/stellar-model";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";

interface History {
  account: string;
  rows: EvidenceOperation[];
  hasMore: boolean;
  oldestPosition: bigint | undefined;
  headCoverage?: LedgerRange;
  reportsGaps: boolean;
  nextPath: string | null;
  cursors: ReadonlySet<string | null>;
}

function readActivityPage(path: string, fresh = false, previous?: History) {
  return cachedRead(path, fresh, value => {
    const page = parseAccountActivityPage(value, path);
    if (previous && page._embedded.records.length) {
      const next = nextRecordPath(path, page);
      const known = new Set(previous.rows.map(row => operationDetailId(row.id)));
      if ((next && previous.cursors.has(recordRequestCursor(next))) ||
          page._embedded.records.some(row => known.has(operationDetailId(row.id)))) {
        throw Error("The account activity continuation repeated an earlier operation or cursor. Please try again.");
      }
      const before = previous.oldestPosition;
      if (before !== undefined) {
        for (const row of page._embedded.records) {
          const position = accountActivityOperationPosition(row);
          if (!position) continue;
          if (BigInt(position.id) >= before)
            throw Error("The account activity continuation returned a newer operation. Please try again.");
          // The page decoder already checked descending order of the remaining witnesses.
          break;
        }
      }
    }
    return page;
  });
}

type PageTarget = "head" | "older";
function historyGapDetails(gap: ReadFailure["historyGap"], path: string, target: PageTarget) {
  if (!gap) return;
  const url = new URL(path, "https://explorer.invalid");
  const cursor = url.searchParams.get("cursor") ?? "";
  const position = parseOperationToid(cursor);
  // Copy exact public TOIDs only. An opaque provider cursor need not be shared.
  if (cursor && !position) url.searchParams.delete("cursor");
  return {
    ...gap,
    older: target === "older",
    request: `/api/orion${url.pathname}${url.search}`,
    cursor: position ? cursor : undefined,
    ledger: position?.ledger,
  };
}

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
  if (attempts.has(id)) return;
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

function oldestActivityPosition(rows: readonly EvidenceOperation[], before?: bigint) {
  for (let index = rows.length - 1; index >= 0; index--) {
    const position = accountActivityOperationPosition(rows[index]);
    if (!position) continue;
    const oldest = BigInt(position.id);
    return before !== undefined && before < oldest ? before : oldest;
  }
  return before;
}

function mergeHistory(account: string, path: string, page: AccountActivityOperationPage, previous?: History): History {
  const nextPath = nextRecordPath(path, page);
  const incoming = page._embedded.records;
  return {
    account, nextPath, hasMore: nextPath !== null, reportsGaps: !!previous?.reportsGaps || accountActivityReportsGaps(page),
    oldestPosition: oldestActivityPosition(incoming, previous?.oldestPosition),
    rows: mergeAccountOperations([...(previous ? [previous.rows] : []), incoming]),
    cursors: new Set(previous?.cursors).add(recordRequestCursor(path)),
  };
}

function retainStagedWindow(current: History, path: string, page: AccountActivityOperationPage, automatic: boolean, maxLiveRows: number): History | "stale" | null {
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
  if (overlap + current.rows.length > maxLiveRows) return mergeHistory(current.account, path, page);
  return {
    ...current,
    oldestPosition: oldestActivityPosition(incoming, current.oldestPosition),
    rows: mergeAccountOperations([incoming, current.rows]),
  };
}

export function useAccountActivity(
  id: string,
  { initialCursor = "", enabled = true, day = "", throughLedger = "", onStagedHeadApplied, liveWindowLimit }: {
    initialCursor?: string;
    enabled?: boolean;
    day?: string;
    throughLedger?: string;
    onStagedHeadApplied?: () => void;
    liveWindowLimit?: number;
  } = {},
) {
  const paused = useExplorerPaused();
  const visible = usePageVisible();
  const key = id + ":" + initialCursor + ":" + day + ":" + throughLedger;
  // Rows survive a section switch. Requests and recovery belong to an activation.
  const [scope, setScope] = useState<ActivityScope>({ key, enabled });
  if (scope.key !== key || scope.enabled !== enabled) setScope({ key, enabled });
  const [history, setHistory] = useState<History>();
  const [failure, setFailure] = useState<{ scope: ActivityScope; read: ReadFailure; path: string; target: PageTarget }>();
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
  const settleHead = useCallback((page?: AccountActivityOperationPage) => {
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
    void readActivityPage(path)
      .then((page) => {
        if (!active) return;
        setHistory({ ...mergeHistory(scope.key, path, page), headCoverage: atHead ? accountActivityHeadCoverage(page) : undefined });
        setFailure(undefined);
        if (atHead) settleHead(page);
      })
      .catch((e) => {
        if (!active) return;
        setFailure({ scope, read: readFailure(e), path, target: "head" });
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
    const stop = front ? streamAccountOperations(id, front, record => {
      if (active && !document.hidden && isAccountActivityAnnouncement(record, id) && record.id !== front)
        stageOperation(staged.current.attempts, record.id);
    }) : undefined;
    const timer = setInterval(() => setPending(readyHeadCount(staged.current)), 1000);
    return () => {
      active = false;
      stop?.();
      clearInterval(timer);
    };
  }, [id, front, live]);
  const load = useCallback(
    (target: PageTarget, automatic?: "announcement" | "demand"): Promise<void> => {
      if (!scope.enabled || activeScope.current !== scope) return Promise.resolve();
      const inFlight = activeRequest.current;
      if (inFlight?.scope === scope) return inFlight.target === target ? inFlight.promise : Promise.resolve();
      const older = target === "older";
      const path = older ? state?.nextPath : initialPath;
      if (!path) return Promise.resolve();
      if (automatic) {
        const pending = staged.current;
        if (automatic === "announcement" && !readyHeadCount(pending)) return Promise.resolve();
        // Charge only IDs known at dispatch. Later announcements keep their own attempts.
        for (const [id, count] of pending.attempts) {
          if (count < HEAD_ATTEMPTS) pending.attempts.set(id, count + 1);
        }
      }
      const request = { scope, target, promise: Promise.resolve() };
      activeRequest.current = request;
      setBusyScope(scope);
      request.promise = (async () => {
        let settledPage: AccountActivityOperationPage | undefined;
        try {
          const page = await readActivityPage(path, !older, older ? state : undefined);
          if (activeScope.current !== scope) return;
          const retained = !older && atHead && state && (automatic || staged.current.attempts.size || liveWindowLimit !== undefined)
            ? retainStagedWindow(state, path, page, !!automatic, liveWindowLimit ?? MAX_STAGED_WINDOW_ROWS) : null;
          if (retained !== "stale") {
            setHistory((previous) => {
              const base = older && previous?.account === scope.key ? previous : undefined;
              let next = retained ?? mergeHistory(scope.key, path, page, base);
              if (older) return { ...next, headCoverage: base?.headCoverage };
              if (!next.reportsGaps && accountActivityReportsGaps(page)) next = { ...next, reportsGaps: true };
              const coverage = atHead && (page._embedded.records.length || !next.rows.length) ? accountActivityHeadCoverage(page) : undefined;
              return coverage && (!next.headCoverage || coverage.through > next.headCoverage.through)
                ? { ...next, headCoverage: coverage } : next;
            });
            settledPage = page;
          }
          setFailure(undefined);
        } catch (e) {
          if (activeScope.current === scope) setFailure({ scope, read: readFailure(e), path, target });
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
    [scope, initialPath, state, atHead, liveWindowLimit, settleHead],
  );
  const refresh = useCallback((demand = false) => live && !document.hidden
    ? load("head", demand ? "demand" : "announcement") : Promise.resolve(), [live, load]);
  const retryHead = useCallback(() => visible && !document.hidden ? load("head") : Promise.resolve(), [load, visible]);
  const loadOlder = useCallback(() => visible && !document.hidden ? load("older") : Promise.resolve(), [load, visible]);
  const retry = useCallback(() => {
    return load(currentFailure?.target ?? (hasState ? "older" : "head"));
  }, [load, currentFailure?.target, hasState]);
  useRateLimitRecovery(enabled && rateLimited, retry);
  return {
    ...state,
    live,
    error: parameterError ?? error,
    historyGap: currentFailure && historyGapDetails(currentFailure.read.historyGap, currentFailure.path, currentFailure.target),
    errorTarget: parameterError ? "head" : currentFailure?.target,
    continuationKey: key,
    continuationPageCount: state ? state.cursors.size - 1 : 0,
    rateLimited,
    busy,
    loading: enabled && !!initialPath && !state && !error,
    pending: atHead ? pending : 0,
    atHead,
    refresh,
    retryHead,
    loadOlder,
    retry,
  };
}
