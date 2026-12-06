"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { Horizon } from "@stellar/stellar-sdk";
import { loadAnalytics, loadFeeStats, loadSnapshot, toLedger, toTransaction } from "@/lib/stellar";
import { errorRetryDelay, readFailure, type ReadFailure } from "@/lib/orion-error";
import { MAX_TIMER_DELAY_MS } from "@/lib/request-control";
import { mergeRecords, type Analytics, type Ledger, type Transaction } from "@/lib/stellar-model";
import type { ConnectionStatus } from "@/lib/live-status";
import { connectStellarLive } from "@/lib/stellar-live";
import { reportLiveFeed } from "@/lib/browser-monitoring";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";

interface NetworkState {
  ledgers: Ledger[];
  transactions: Transaction[];
  fees: Horizon.HorizonApi.FeeStatsResponse | null;
  status: ConnectionStatus;
  failure: ReadFailure | null;
  now: number;
  received: number;
}

type NetworkWindow = Pick<NetworkState, "ledgers" | "transactions">;
const emptyWindow: NetworkWindow = { ledgers: [], transactions: [] };
const initial: NetworkState = { ...emptyWindow, fees: null,
  status: "connecting", failure: null, now: 0, received: 0 };
const STREAM_STALL_MS = 35_000;
const SNAPSHOT_POLL_MS = 10_000;

export function useStellarNetwork({
  analytics: analyticsEnabled = true,
  enabled = true,
}: { analytics?: boolean; enabled?: boolean } = {}) {
  const [network, setNetwork] = useState(initial);
  const liveWindow = useRef(emptyWindow);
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
    let retries = 0;
    let nextSnapshotAt = 0;
    let foregroundSince = 0;
    let lastLedgerAt = 0;
    let transactionInterruptedAt = 0;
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
        if (active && !document.hidden) setNetwork(previous => ({ ...previous, fees }));
      }).catch(() => {}).finally(() => { feesInFlight = false; });
    };

    const pollSnapshot = async () => {
      if (!active || document.hidden || !navigator.onLine || waitingForRateLimitRetry ||
          pollInFlight || Date.now() < nextPollAt) return;
      pollInFlight = true;
      nextPollAt = Date.now() + SNAPSHOT_POLL_MS;
      try {
        const snapshot = await loadSnapshot();
        if (active && !document.hidden) {
          const previousCursor = liveWindow.current.ledgers[0]?.paging_token;
          const records = retain(snapshot);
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
    const visibility = () => {
      if (document.hidden) return;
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
      try {
        const snapshot = await loadSnapshot();
        if (!active) return;
        retries = 0;
        foregroundSince = Date.now();
        if (initialSnapshotFailedAt) {
          if (!document.hidden) reportLiveFeed("initial_snapshot_recovered", foregroundSince - initialSnapshotFailedAt);
          initialSnapshotFailedAt = 0;
        }
        // The seed already fulfilled the next snapshot poll.
        nextPollAt = foregroundSince + SNAPSHOT_POLL_MS;
        const records = retain(snapshot);
        setNetwork(previous => ({ ...previous, ...records, status: "connecting", failure: null, now: Date.now() }));
        const close = connectStellarLive({
          ledgersCursor: records.ledgers[0]?.paging_token ?? "now",
          transactionsCursor: records.transactions[0]?.paging_token ?? "now",
          onBatch(batch) {
            if (!active) return;
            const previous = liveWindow.current;
            const { ledgers } = retain({ ledgers: batch.ledgers.map(toLedger), transactions: batch.transactions.map(toTransaction) });
            const cursor = previous.ledgers[0]?.paging_token;
            const advancing = ledgers[0]?.paging_token === cursor ? [] : ledgers.filter(record => BigInt(record.paging_token) > BigInt(cursor ?? "0"));
            lastLedgerAt = Math.max(lastLedgerAt, batch.lastLedgerAt);
            if (batch.ledgerState === "live" || batch.transactionState === "live") consecutivePollFailures = 0;
            if (batch.transactionState === "live") transactionInterruptedAt = 0;
            else if (batch.transactionState === "reconnecting" && !transactionInterruptedAt) {
              transactionInterruptedAt = Date.now();
            }
            received += advancing.length;
            if (advancing.some(record => record.sequence % 6 === 0)) refreshFees();
          },
          onUnavailable() {
            if (!active || polling) return;
            polling = true;
            reportLiveFeed("snapshot_fallback");
            void pollSnapshot();
          },
        });
        closeStreams.push(close);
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
      const transactionStalled = transactionInterruptedAt > 0 &&
        now - Math.max(foregroundSince, transactionInterruptedAt) > STREAM_STALL_MS;
      if (polling || ledgerStalled || transactionStalled) void pollSnapshot();

      const streamFresh = lastLedgerAt > 0 && now - lastLedgerAt <= STREAM_STALL_MS;
      const snapshotFresh = lastPolledLedgerAt > 0 && now - lastPolledLedgerAt <= STREAM_STALL_MS;
      const recovering = (ledgerStalled && !snapshotFresh) ||
        (transactionStalled && now - lastPollAt > STREAM_STALL_MS);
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
      for (const close of closeStreams) close();
      closeStreams = [];
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [paused, revision, enabled]);

  const togglePaused = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting" }));
    setPaused(value => !value);
  }, []);
  const reload = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting", failure: null }));
    refresh();
  }, []);
  const { failure, ...state } = enabled ? network : initial;
  const projectedAnalytics = enabled ? analytics : { accounts: [], payments: [], contracts: [], errors: [] };
  return { ...state, error: failure?.message ?? null, rateLimited, status: paused ? "paused" as const : state.status, analytics: projectedAnalytics, paused,
    togglePaused, refresh: reload };
}
