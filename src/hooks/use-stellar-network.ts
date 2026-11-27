"use client";

import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import type { Horizon } from "@stellar/stellar-sdk";
import { errorRetryDelay, loadAnalytics, loadSnapshot, readableError, stellar, toLedger, toOperation, toTransaction } from "@/lib/stellar";
import { mergeRecords, type Analytics, type Ledger, type Operation, type Transaction } from "@/lib/stellar-model";
import { connectStellarLive } from "@/lib/stellar-live";
import { useRateLimitRecovery } from "./use-rate-limit-recovery";

export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "offline" | "paused";
interface NetworkState {
  ledgers: Ledger[];
  transactions: Transaction[];
  operations: Operation[];
  fees: Horizon.HorizonApi.FeeStatsResponse | null;
  status: ConnectionStatus;
  error: string | null;
  now: number;
  received: number;
}

const initial: NetworkState = { ledgers: [], transactions: [], operations: [], fees: null,
  status: "connecting", error: null, now: 0, received: 0 };
const subscribeVisibility = (callback: () => void) => {
  document.addEventListener("visibilitychange", callback);
  return () => document.removeEventListener("visibilitychange", callback);
};
const isVisible = () => !document.hidden;
const serverVisible = () => true;

export function useStellarNetwork({
  operations: operationsEnabled = false,
  analytics: analyticsEnabled = true,
}: { operations?: boolean; analytics?: boolean } = {}) {
  const [network, setNetwork] = useState(initial);
  const [paused, setPaused] = useState(false);
  const [revision, refresh] = useReducer(value => value + 1, 0);
  useRateLimitRecovery(network.error, refresh);
  const [analytics, setAnalytics] = useState<Analytics>({ accounts: [], payments: [], contracts: [], errors: [] });
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, serverVisible);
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
    let lastLedgerAt = 0;
    let ledgerState: ConnectionStatus = "connecting";
    let transactionState: ConnectionStatus = "connecting";
    let ledgerBuffer: Ledger[] = [];
    let transactionBuffer: Transaction[] = [];
    let operationBuffer: Operation[] = [];
    let operationsInFlight = false;
    let feesInFlight = false;
    let received = 0;
    let poll: ReturnType<typeof setInterval> | undefined;
    let polling = false;
    let pollInFlight = false;
    let nextPollAt = 0;
    const pollSnapshot = async () => {
      if (!active || document.hidden || pollInFlight || Date.now() < nextPollAt) return;
      pollInFlight = true;
      try {
        const snapshot = await loadSnapshot();
        if (active && !document.hidden) setNetwork(previous => ({ ...previous, ...snapshot,
          status: "live", error: null, now: Date.now() }));
        retries = 0;
      } catch (error) {
        nextPollAt = Date.now() + errorRetryDelay(error, retries++);
        const message = readableError(error);
        if (active && !document.hidden) setNetwork(previous => ({ ...previous,
          status: "offline", error: message, now: Date.now() }));
      } finally { pollInFlight = false; }
    };
    const visibility = () => {
      if (document.hidden) return;
      if (polling) void pollSnapshot();
      else if (!started) void start();
    };

    const start = async () => {
      if (!active || document.hidden || started) return;
      started = true;
      try {
        const snapshot = await loadSnapshot();
        if (!active) return;
        retries = 0;
        lastLedgerAt = Date.now();
        setNetwork(previous => ({ ...previous, ...snapshot, status: "connecting", error: null, now: Date.now() }));
        let ledgerCursor = snapshot.ledgers[0]?.paging_token ?? "0";
        let transactionCursor = snapshot.transactions[0]?.paging_token ?? "0";
        const close = connectStellarLive({
          ledgersCursor: snapshot.ledgers[0]?.paging_token ?? "now",
          transactionsCursor: snapshot.transactions[0]?.paging_token ?? "now",
          onBatch(batch) {
            if (!active) return;
            const ledgers = batch.ledgers.filter(record => BigInt(record.paging_token) > BigInt(ledgerCursor));
            const transactions = batch.transactions.filter(record => BigInt(record.paging_token) > BigInt(transactionCursor));
            if (ledgers.length) ledgerCursor = ledgers[0].paging_token;
            if (transactions.length) transactionCursor = transactions[0].paging_token;
            ledgerBuffer = mergeRecords(ledgerBuffer, ledgers.map(toLedger), 60);
            transactionBuffer = mergeRecords(transactionBuffer, transactions.map(toTransaction), 120);
            lastLedgerAt = Math.max(lastLedgerAt, batch.lastLedgerAt);
            ledgerState = batch.ledgerState;
            transactionState = batch.transactionState;
            received += ledgers.length;
            if (ledgers.length && operationsEnabledRef.current && !operationsInFlight) {
              operationsInFlight = true;
              void stellar.operations().order("desc").limit(60).call().then(page => {
                if (active && !document.hidden) operationBuffer = page.records.map(toOperation);
              }).catch(() => {}).finally(() => { operationsInFlight = false; });
            }
            if (ledgers.some(record => record.sequence % 6 === 0) && !feesInFlight) {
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
        const message = readableError(error);
        setNetwork(previous => ({ ...previous, status: "offline", error: message, now: Date.now() }));
        retry = setTimeout(() => void start(), errorRetryDelay(error, retries++));
      }
    };

    void start();
    // Coalesce high-volume transaction events into one React update per second.
    const flush = setInterval(() => {
      if (!active || document.hidden || polling) return;
      const ledgers = ledgerBuffer, transactions = transactionBuffer, operations = operationBuffer;
      ledgerBuffer = []; transactionBuffer = []; operationBuffer = [];
      const newLedgers = received;
      received = 0;
      setNetwork(previous => {
        const stale = lastLedgerAt > 0 && Date.now() - lastLedgerAt > 25000;
        const status: ConnectionStatus = !navigator.onLine ? "offline"
          : stale || ledgerState === "reconnecting" || transactionState === "reconnecting" ? "reconnecting"
          : ledgerState === "live" && transactionState === "live" ? "live" : previous.error ? "offline" : "connecting";
        // Clock-only ticks do not invalidate every chart every second.
        if (!ledgers.length && !transactions.length && !operations.length && status === previous.status
          && Date.now() - previous.now < 10000) return previous;
        return { ...previous, ledgers: ledgers.length ? mergeRecords(previous.ledgers, ledgers, 60) : previous.ledgers,
          transactions: transactions.length ? mergeRecords(previous.transactions, transactions, 120) : previous.transactions,
          operations: operations.length ? mergeRecords(previous.operations, operations, 60) : previous.operations,
          status, now: Date.now(), received: previous.received + newLedgers };
      });
    }, 1000);
    const online = () => refresh();
    const pageshow = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    window.addEventListener("online", online);
    window.addEventListener("pageshow", pageshow);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      clearInterval(flush);
      if (retry) clearTimeout(retry);
      if (poll) clearInterval(poll);
      for (const close of closeStreams) close();
      closeStreams = [];
      window.removeEventListener("online", online);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [paused, revision]);

  const togglePaused = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting" }));
    setPaused(value => !value);
  }, []);
  const reload = useCallback(() => {
    setNetwork(previous => ({ ...previous, status: "connecting", error: null }));
    refresh();
  }, []);
  return { ...network, status: paused ? "paused" as const : network.status, analytics, paused,
    togglePaused, refresh: reload };
}
