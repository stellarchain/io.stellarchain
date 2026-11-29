"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { Horizon } from "@stellar/stellar-sdk";
import { loadAnalytics, loadSnapshot, stellar, toLedger, toOperation, toTransaction } from "@/lib/stellar";
import { errorRetryDelay, readFailure, type ReadFailure } from "@/lib/orion-error";
import { MAX_TIMER_DELAY_MS } from "@/lib/request-control";
import { mergeRecords, type Analytics, type Ledger, type Operation, type Transaction } from "@/lib/stellar-model";
import type { ConnectionStatus } from "@/lib/live-status";
import { connectStellarLive } from "@/lib/stellar-live";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";
import { usePageVisible } from "./use-page-visible";

interface NetworkState {
  ledgers: Ledger[];
  transactions: Transaction[];
  operations: Operation[];
  fees: Horizon.HorizonApi.FeeStatsResponse | null;
  status: ConnectionStatus;
  failure: ReadFailure | null;
  now: number;
  received: number;
}

type NetworkWindow = Pick<NetworkState, "ledgers" | "transactions">;
const emptyWindow: NetworkWindow = { ledgers: [], transactions: [] };
const initial: NetworkState = { ...emptyWindow, operations: [], fees: null,
  status: "connecting", failure: null, now: 0, received: 0 };

export function useStellarNetwork({
  operations: operationsEnabled = false,
  analytics: analyticsEnabled = true,
}: { operations?: boolean; analytics?: boolean } = {}) {
  const [network, setNetwork] = useState(initial);
  const liveWindow = useRef(emptyWindow);
  const [paused, setPaused] = useState(false);
  const [revision, refresh] = useReducer(value => value + 1, 0);
  const rateLimited = network.failure?.status === 429;
  useRateLimitRecovery(rateLimited, refresh);
  const [analytics, setAnalytics] = useState<Analytics>({ accounts: [], payments: [], contracts: [], errors: [] });
  const visible = usePageVisible();
  const operationsEnabledRef = useRef(operationsEnabled);
  useEffect(() => { operationsEnabledRef.current = operationsEnabled; }, [operationsEnabled]);

  useEffect(() => {
    if (paused || !visible || !analyticsEnabled || document.hidden) return;
    const controller = new AbortController();
    const update = async () => {
      const result = await loadAnalytics(controller.signal);
      if (!controller.signal.aborted) setAnalytics(result);
    };
    void update();
    const interval = setInterval(() => void update(), 60000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [revision, paused, visible, analyticsEnabled]);

  useEffect(() => {
    if (!operationsEnabled || paused || !visible || document.hidden) return;
    let active = true;
    void stellar.operations().order("desc").limit(60).call().then(page => {
      if (active) setNetwork(previous => ({ ...previous, operations: page.records.map(toOperation) }));
    }).catch(() => {
      // The records reader owns the inline error. This optional head only
      // signals fresh records; it must not take the network snapshot offline.
    });
    return () => { active = false; };
  }, [operationsEnabled, paused, visible, revision]);

  useEffect(() => {
    if (paused) return;
    let active = true;
    let started = false;
    let closeStreams: (() => void)[] = [];
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    let nextSnapshotAt = 0;
    let lastLedgerAt = 0;
    let ledgerState: ConnectionStatus = "connecting";
    let transactionState: ConnectionStatus = "connecting";
    let operationBuffer: Operation[] = [];
    let operationsInFlight = false;
    let feesInFlight = false;
    let received = 0;
    let poll: ReturnType<typeof setInterval> | undefined;
    let polling = false;
    let pollInFlight = false;
    let nextPollAt = 0;
    let waitingForRateLimitRetry = false;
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

    const pollSnapshot = async () => {
      if (!active || document.hidden || waitingForRateLimitRetry || pollInFlight || Date.now() < nextPollAt) return;
      pollInFlight = true;
      try {
        const snapshot = await loadSnapshot();
        if (active && !document.hidden) {
          const records = retain(snapshot);
          setNetwork(previous => ({ ...previous, ...records, fees: snapshot.fees,
            status: "live", failure: null, now: Date.now() }));
        }
        retries = 0;
      } catch (error) {
        if (!surfaceSnapshotFailure(error)) nextPollAt = Date.now() + errorRetryDelay(error, retries++);
      } finally { pollInFlight = false; }
    };
    const visibility = () => {
      if (document.hidden) return;
      if (polling) void pollSnapshot();
      else if (!started) void start();
    };

    const retryStart = (delay: number) => {
      clearTimeout(retry);
      retry = setTimeout(() => void start(), Math.min(delay, MAX_TIMER_DELAY_MS));
    };
    const start = async () => {
      if (!active || document.hidden || waitingForRateLimitRetry || started) return;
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
        lastLedgerAt = Date.now();
        const records = retain(snapshot);
        setNetwork(previous => ({ ...previous, ...records, fees: snapshot.fees, status: "connecting", failure: null, now: Date.now() }));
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
            ledgerState = batch.ledgerState;
            transactionState = batch.transactionState;
            received += advancing.length;
            if (advancing.length && operationsEnabledRef.current && !operationsInFlight) {
              operationsInFlight = true;
              void stellar.operations().order("desc").limit(60).call().then(page => {
                if (active && !document.hidden) operationBuffer = page.records.map(toOperation);
              }).catch(() => {}).finally(() => { operationsInFlight = false; });
            }
            if (advancing.some(record => record.sequence % 6 === 0) && !feesInFlight) {
              feesInFlight = true;
              void stellar.feeStats().then(fees => {
                if (active && !document.hidden) setNetwork(previous => ({ ...previous, fees }));
              }).catch(() => {}).finally(() => { feesInFlight = false; });
            }
          },
          onUnavailable() {
            if (!active || polling) return;
            polling = true;
            void pollSnapshot();
            poll = setInterval(() => void pollSnapshot(), 10000);
          },
        });
        closeStreams.push(close);
      } catch (error) {
        if (!active) return;
        started = false;
        if (surfaceSnapshotFailure(error)) return;
        const delay = errorRetryDelay(error, retries++);
        nextSnapshotAt = Date.now() + delay;
        retryStart(delay);
      }
    };

    void start();
    // Coalesce high-volume transaction events into one React update per second.
    const flush = setInterval(() => {
      if (!active || document.hidden || polling) return;
      const { ledgers, transactions } = liveWindow.current, operations = operationBuffer;
      operationBuffer = [];
      const newLedgers = received;
      received = 0;
      setNetwork(previous => {
        const stale = lastLedgerAt > 0 && Date.now() - lastLedgerAt > 25000;
        const status: ConnectionStatus = !navigator.onLine ? "offline"
          : stale || ledgerState === "reconnecting" || transactionState === "reconnecting" ? "reconnecting"
          : ledgerState === "live" && transactionState === "live" ? "live" : previous.failure?.message ? "offline" : "connecting";
        // Repeated batches and clock-only ticks do not invalidate every chart every second.
        const now = Date.now();
        if (ledgers === previous.ledgers && transactions === previous.transactions && !operations.length
          && !newLedgers && status === previous.status && now - previous.now < 10000) return previous;
        return { ...previous, ledgers, transactions,
          operations: operations.length ? mergeRecords(previous.operations, operations, 60) : previous.operations,
          status, now, received: previous.received + newLedgers };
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
      if (poll) clearInterval(poll);
      for (const close of closeStreams) close();
      closeStreams = [];
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [paused, revision]);

  const togglePaused = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting" }));
    setPaused(value => !value);
  }, []);
  const reload = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting", failure: null }));
    refresh();
  }, []);
  const { failure, ...state } = network;
  return { ...state, error: failure?.message ?? null, rateLimited, status: paused ? "paused" as const : state.status, analytics, paused,
    togglePaused, refresh: reload };
}
