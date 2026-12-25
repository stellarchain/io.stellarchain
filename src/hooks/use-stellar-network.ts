"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Horizon } from "@stellar/stellar-sdk";
import { loadAnalytics, loadFeeStats, loadLedgerSnapshot, loadLiveTransactions, toLedger } from "@/lib/stellar";
import { feeStatsFailed, feeStatsRead } from "@/lib/fee-market";
import { errorRetryDelay, readFailure, type ReadFailure } from "@/lib/orion-error";
import { MAX_TIMER_DELAY_MS } from "@/lib/request-control";
import { mergeRecords, type Analytics, type Ledger, type Transaction } from "@/lib/stellar-model";
import type { ConnectionStatus } from "@/lib/live-status";
import { connectStellarLive } from "@/lib/stellar-live";
import { createLiveTransactionReads, reportsLiveFailure } from "@/lib/live-transactions";
import { reportLiveFeed } from "@/lib/browser-monitoring";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";

interface NetworkState {
  ledgers: Ledger[];
  transactions: Transaction[];
  /** Whether `transactions` is a page that was read: an empty list before that is not an empty network. */
  transactionsRead: boolean;
  fees: Horizon.HorizonApi.FeeStatsResponse | null;
  /** When `fees` was read, in ms; 0 before the first reading. */
  feesAt: number;
  /** The latest refresh failed, so `fees` is the reading of `feesAt`, not the present. */
  feesFailed: boolean;
  status: ConnectionStatus;
  failure: ReadFailure | null;
  /** Why the live transactions cannot be read, once their reader should be told. The ledgers may still be arriving. */
  transactionsFailure: ReadFailure | null;
  now: number;
  received: number;
}

type NetworkWindow = Pick<NetworkState, "ledgers" | "transactions">;
const emptyWindow: NetworkWindow = { ledgers: [], transactions: [] };
const initial: NetworkState = { ...emptyWindow, transactionsRead: false, fees: null, feesAt: 0, feesFailed: false,
  status: "connecting", failure: null, transactionsFailure: null, now: 0, received: 0 };
const STREAM_STALL_MS = 35_000;
// Moving between two pages that show transactions keeps one window.
const TRANSACTION_LINGER_MS = 5_000;
const idle = () => {};
const SNAPSHOT_POLL_MS = 10_000;
const SSE_RETRY_MS = 120_000;

export function useStellarNetwork({
  analytics: analyticsEnabled = true,
  enabled = true,
}: { analytics?: boolean; enabled?: boolean } = {}) {
  const [network, setNetwork] = useState(initial);
  const liveWindow = useRef(emptyWindow);
  // Live transactions are read only while something on the page shows them.
  const reading = useRef(false);
  const readers = useRef(0);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  const follow = useRef(idle);
  const [transactionReads] = useState(() =>
    createLiveTransactionReads({ read: loadLiveTransactions, retryDelay: errorRetryDelay }));
  /** Declares something that shows live transactions; the returned function withdraws it. */
  const readTransactions = useCallback(() => {
    clearTimeout(release.current);
    readers.current += 1;
    reading.current = true;
    follow.current();
    return () => {
      readers.current -= 1;
      if (readers.current > 0) return;
      release.current = setTimeout(() => {
        // A later reader fills the window again instead of finding rows from before a gap.
        reading.current = false;
        transactionReads.reset();
        if (liveWindow.current.transactions.length) liveWindow.current = { ...liveWindow.current, transactions: [] };
        setNetwork(previous => previous.transactionsRead || previous.transactions.length || previous.transactionsFailure
          ? { ...previous, transactions: [], transactionsRead: false, transactionsFailure: null } : previous);
      }, TRANSACTION_LINGER_MS);
    };
  }, [transactionReads]);
  useEffect(() => () => clearTimeout(release.current), []);
  const [paused, setPaused] = useState(false);
  const [revision, refresh] = useReducer(value => value + 1, 0);
  const rateLimited = enabled && network.failure?.status === 429;
  useRateLimitRecovery(rateLimited, refresh);
  const [analytics, setAnalytics] = useState<Analytics>({ accounts: [], payments: [], contracts: [], errors: [] });
  const visible = usePageVisible();

  useEffect(() => {
    if (!enabled || paused || !visible || !analyticsEnabled || document.hidden) return;
    const controller = new AbortController();
    const update = async () => {
      if (!navigator.onLine) return;
      const result = await loadAnalytics(controller.signal);
      if (!controller.signal.aborted) setAnalytics(result);
    };
    void update();
    const interval = setInterval(() => void update(), 60000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [revision, paused, visible, analyticsEnabled, enabled]);

  useEffect(() => {
    if (!enabled || paused) return;
    let active = true;
    let started = false;
    let closeStreams: (() => void)[] = [];
    let retry: ReturnType<typeof setTimeout> | undefined;
    let sseRetry: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    let nextSnapshotAt = 0;
    let foregroundSince = 0;
    let lastLedgerAt = 0;
    let lastPollAt = 0;
    let lastPolledLedgerAt = 0;
    let feesInFlight = false;
    let received = 0;
    let polling = false;
    let pollInFlight = false;
    let consecutivePollFailures = 0;
    let nextPollAt = 0;
    let waitingForRateLimitRetry = false;
    let stalledSince = 0;
    let initialSnapshotFailedAt = 0;
    const surfaceSnapshotFailure = (error: unknown) => {
      if (!active || document.hidden) return false;
      const failure = readFailure(error);
      waitingForRateLimitRetry = failure.status === 429;
      setNetwork(previous => ({ ...previous, status: "offline", failure, now: Date.now() }));
      return waitingForRateLimitRetry;
    };

    // The latest confirmed window belongs to this provider across stream reconnects.
    const retain = (incoming: NetworkWindow): NetworkWindow => {
      const previous = liveWindow.current;
      const ledgers = mergeRecords(previous.ledgers, incoming.ledgers, 60);
      const transactions = mergeRecords(previous.transactions, incoming.transactions, 120);
      if (ledgers !== previous.ledgers || transactions !== previous.transactions) liveWindow.current = { ledgers, transactions };
      return liveWindow.current;
    };

    const refreshFees = () => {
      if (!active || document.hidden || !navigator.onLine || feesInFlight) return;
      feesInFlight = true;
      void loadFeeStats().then(fees => {
        if (active && !document.hidden) setNetwork(previous => ({ ...previous, ...feeStatsRead(fees, Date.now()) }));
      }).catch(() => {
        // The fee sample is optional: a failed refresh never fails the feed. The last reading is kept and marked as not current.
        if (active && !document.hidden) setNetwork(feeStatsFailed);
      }).finally(() => { feesInFlight = false; });
    };

    const pollSnapshot = async () => {
      if (!active || document.hidden || !navigator.onLine || waitingForRateLimitRetry ||
          pollInFlight || Date.now() < nextPollAt) return;
      pollInFlight = true;
      nextPollAt = Date.now() + SNAPSHOT_POLL_MS;
      try {
        const ledgers = await loadLedgerSnapshot();
        if (active && !document.hidden) {
          const previousCursor = liveWindow.current.ledgers[0]?.paging_token;
          const records = retain({ ledgers, transactions: [] });
          lastPollAt = Date.now();
          if (records.ledgers[0]?.paging_token !== previousCursor) lastPolledLedgerAt = lastPollAt;
          setNetwork(previous => ({ ...previous, ...records, failure: null, now: lastPollAt }));
          refreshFees();
        }
        retries = 0;
        consecutivePollFailures = 0;
      } catch (error) {
        const failure = readFailure(error);
        if (failure.status === 429 || ++consecutivePollFailures >= 2 || !liveWindow.current.ledgers.length) {
          if (!surfaceSnapshotFailure(error)) {
            nextPollAt = Math.max(nextPollAt, Date.now() + errorRetryDelay(error, retries++));
          }
        } else {
          nextPollAt = Math.max(nextPollAt, Date.now() + errorRetryDelay(error, retries++));
        }
      } finally { pollInFlight = false; }
    };
    // Closed ledgers are the clock. A page that shows transactions reads their newest page once
    // to fill its window, and again after each ledger that carried some: one small read per
    // ledger, shared by every reader, in place of a stream of every transaction on the network.
    const followTransactions = async () => {
      if (!active || !reading.current || document.hidden || !navigator.onLine || waitingForRateLimitRetry) return;
      try {
        const page = await transactionReads.next(liveWindow.current.ledgers, liveWindow.current.transactions);
        if (!page || !active || !reading.current) return;
        const { transactions } = retain({ ledgers: [], transactions: page });
        setNetwork(previous => previous.transactions === transactions && previous.transactionsRead && !previous.transactionsFailure
          ? previous : { ...previous, transactions, transactionsRead: true, transactionsFailure: null });
      } catch {
        // The page is read again after its retry delay. One lost request is not news; a second, or a rate limit, is.
        const failed = transactionReads.failure;
        if (!failed || !active || !reading.current || document.hidden) return;
        const transactionsFailure = readFailure(failed.error);
        if (reportsLiveFailure(transactionsFailure.status, failed.consecutive)) setNetwork(previous => ({ ...previous, transactionsFailure }));
      }
    };
    follow.current = () => void followTransactions();
    const visibility = () => {
      if (document.hidden) return;
      void followTransactions();
      // Deliberate suspension is outside the window in which progress is expected.
      if (foregroundSince) foregroundSince = Date.now();
      if (stalledSince) stalledSince = Date.now();
      if (polling) void pollSnapshot();
      else if (!started) void start();
    };

    const retryStart = (delay: number) => {
      clearTimeout(retry);
      retry = setTimeout(() => void start(), Math.min(delay, MAX_TIMER_DELAY_MS));
    };
    const start = async () => {
      if (!active || document.hidden || !navigator.onLine || waitingForRateLimitRetry || started) return;
      const wait = nextSnapshotAt - Date.now();
      if (wait > 0) {
        retryStart(wait);
        return;
      }
      started = true;
      // Transactions are read alongside the ledgers, not after them.
      void followTransactions();
      try {
        const snapshot = await loadLedgerSnapshot();
        if (!active) return;
        retries = 0;
        foregroundSince = Date.now();
        if (initialSnapshotFailedAt) {
          if (!document.hidden) reportLiveFeed("initial_snapshot_recovered", foregroundSince - initialSnapshotFailedAt);
          initialSnapshotFailedAt = 0;
        }
        // The seed already fulfilled the next snapshot poll.
        nextPollAt = foregroundSince + SNAPSHOT_POLL_MS;
        const records = retain({ ledgers: snapshot, transactions: [] });
        setNetwork(previous => ({ ...previous, ...records, status: "connecting", failure: null, now: Date.now() }));
        const close = connectStellarLive({
          ledgersCursor: records.ledgers[0]?.paging_token ?? "now",
          onBatch(batch) {
            if (!active) return;
            const cursor = liveWindow.current.ledgers[0]?.paging_token;
            const { ledgers } = retain({ ledgers: batch.ledgers.map(toLedger), transactions: [] });
            const advancing = ledgers[0]?.paging_token === cursor ? [] : ledgers.filter(record => BigInt(record.paging_token) > BigInt(cursor ?? "0"));
            lastLedgerAt = Math.max(lastLedgerAt, batch.lastLedgerAt);
            if (batch.ledgerState === "live") consecutivePollFailures = 0;
            received += advancing.length;
            if (advancing.some(record => record.sequence % 6 === 0)) refreshFees();
            if (advancing.length) void followTransactions();
          },
          onUnavailable(reason, errorLine) {
            if (!active || polling) return;
            polling = true;
            reportLiveFeed("snapshot_fallback", undefined, reason, errorLine);
            void pollSnapshot();
            // Workers without SharedWorker support (e.g. iOS Safari) stay on polling; transient
            // worker/handshake failures get one bounded retry window instead of latching forever.
            if (sseRetry) clearTimeout(sseRetry);
            if (reason !== "unsupported") {
              sseRetry = setTimeout(() => {
                if (!active || document.hidden || !navigator.onLine || !polling) return;
                polling = false;
                started = false;
                void start();
              }, SSE_RETRY_MS);
            }
          },
        });
        closeStreams.push(close);
        // The ledgers just read may already be past the transactions held.
        void followTransactions();
        refreshFees();
      } catch (error) {
        if (!active) return;
        started = false;
        if (!initialSnapshotFailedAt && !liveWindow.current.ledgers.length && !document.hidden && navigator.onLine) {
          initialSnapshotFailedAt = Date.now();
          reportLiveFeed("initial_snapshot_failed");
        }
        if (surfaceSnapshotFailure(error)) return;
        const delay = errorRetryDelay(error, retries++);
        nextSnapshotAt = Date.now() + delay;
        retryStart(delay);
      }
    };

    void start();
    // Coalesce high-volume transaction events into one React update per second.
    const flush = setInterval(() => {
      if (!active || document.hidden) return;
      const now = Date.now();
      const ledgerStalled = foregroundSince > 0 && now - Math.max(foregroundSince, lastLedgerAt) > STREAM_STALL_MS;
      // The transactions shown have been behind the ledgers for longer than a retry explains.
      const transactionStalled = transactionReads.behindSince > 0 &&
        now - Math.max(foregroundSince, transactionReads.behindSince) > STREAM_STALL_MS;
      if (polling || ledgerStalled) void pollSnapshot();
      void followTransactions();

      const streamFresh = lastLedgerAt > 0 && now - lastLedgerAt <= STREAM_STALL_MS;
      const snapshotFresh = lastPolledLedgerAt > 0 && now - lastPolledLedgerAt <= STREAM_STALL_MS;
      const recovering = (ledgerStalled && !snapshotFresh) || transactionStalled;
      if (!navigator.onLine) stalledSince = 0;
      else if (recovering && !stalledSince) {
        stalledSince = now;
        reportLiveFeed("stalled");
      } else if (!recovering && stalledSince && (streamFresh || snapshotFresh)) {
        reportLiveFeed("recovered", now - stalledSince);
        stalledSince = 0;
      }
      const { ledgers, transactions } = liveWindow.current;
      const newLedgers = received;
      received = 0;
      setNetwork(previous => {
        const streamRecovered = streamFresh && !transactionStalled;
        const failure = streamRecovered && previous.failure?.status !== 429 ? null : previous.failure;
        const status: ConnectionStatus = !navigator.onLine || failure ? "offline"
          : recovering ? "reconnecting" : streamFresh || snapshotFresh ? "live" : "connecting";
        // Repeated batches and clock-only ticks do not invalidate every chart every second.
        if (ledgers === previous.ledgers && transactions === previous.transactions &&
          !newLedgers && status === previous.status && failure === previous.failure && now - previous.now < 10000) return previous;
        return { ...previous, ledgers, transactions,
          status, failure, now, received: previous.received + newLedgers };
      });
    }, 1000);
    const reconnect = () => { if (!waitingForRateLimitRetry) refresh(); };
    const pageshow = (event: PageTransitionEvent) => { if (event.persisted) reconnect(); };
    window.addEventListener("online", reconnect);
    window.addEventListener("pageshow", pageshow);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      clearInterval(flush);
      if (retry) clearTimeout(retry);
      if (sseRetry) clearTimeout(sseRetry);
      follow.current = idle;
      for (const close of closeStreams) close();
      closeStreams = [];
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [paused, revision, enabled, transactionReads]);

  const togglePaused = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting" }));
    setPaused(value => !value);
  }, []);
  const transactionsRateLimited = network.transactionsFailure?.status === 429;
  const reload = useCallback(() => {
    // Asked for by hand, the transactions are read now, unless the source said when to ask again.
    if (!transactionsRateLimited) transactionReads.reset();
    setNetwork(previous => ({ ...previous, status: "connecting", failure: null, transactionsFailure: null }));
    refresh();
  }, [transactionReads, transactionsRateLimited]);
  const { failure, transactionsFailure, ...state } = enabled ? network : initial;
  const projectedAnalytics = useMemo(
    () => enabled ? analytics : { accounts: [], payments: [], contracts: [], errors: [] },
    [enabled, analytics],
  );
  return useMemo(() => ({
    ledgers: state.ledgers,
    transactions: state.transactions,
    transactionsRead: state.transactionsRead,
    fees: state.fees,
    feesAt: state.feesAt,
    feesFailed: state.feesFailed,
    now: state.now,
    received: state.received,
    error: failure?.message ?? transactionsFailure?.message ?? null,
    rateLimited,
    status: paused ? "paused" as const : state.status,
    analytics: projectedAnalytics,
    paused,
    togglePaused,
    refresh: reload,
    readTransactions,
  }), [
    state.ledgers, state.transactions, state.transactionsRead, state.fees, state.feesAt, state.feesFailed,
    state.now, state.received, failure, transactionsFailure, rateLimited, state.status, projectedAnalytics,
    paused, togglePaused, reload, readTransactions,
  ]);
}
