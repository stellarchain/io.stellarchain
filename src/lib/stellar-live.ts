import type { Horizon } from "@stellar/stellar-sdk";
import { currentExplorerEpoch } from "./network-epoch-client";

// Change the URL and name together when rolling out a new worker projection.
const LIVE_WORKER_VERSION = 10;

export interface LiveBatch {
  type: "batch";
  ledgers: Horizon.ServerApi.LedgerRecord[];
  transactions: Horizon.ServerApi.TransactionRecord[];
  ledgerState: "connecting" | "live" | "reconnecting";
  transactionState: "connecting" | "live" | "reconnecting";
  lastLedgerAt: number;
  received: number;
}

export function connectStellarLive(options: {
  ledgersCursor: string;
  transactionsCursor: string;
  onBatch: (batch: LiveBatch) => void;
  onUnavailable: () => void;
}): () => void {
  // Unsupported or blocked workers use finite polling instead of opening more SSEs.
  if (typeof SharedWorker === "undefined") {
    options.onUnavailable();
    return () => {};
  }
  let worker: SharedWorker;
  try {
    const epoch = currentExplorerEpoch();
    worker = new SharedWorker(`/stellar-live-worker.js?v=${LIVE_WORKER_VERSION}${epoch ? `&epoch=${epoch}` : ""}`, {
      name: `stellarchain-live-v${LIVE_WORKER_VERSION}${epoch ? `-${epoch}` : ""}`,
    });
  } catch {
    options.onUnavailable();
    return () => {};
  }
  let closed = false;
  let ready = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const scheduleHandshake = () => {
    clearTimeout(timeout);
    if (ready || document.hidden) return;
    timeout = setTimeout(() => {
      if (!ready && !document.hidden) unavailable();
    }, 5000);
  };
  const visibility = () => {
    if (closed) return;
    scheduleHandshake();
    worker.port.postMessage({ type: "visibility", visible: !document.hidden });
  };
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", close);
    worker.onerror = null;
    worker.port.onmessage = null;
    worker.port.onmessageerror = null;
    worker.port.postMessage({ type: "disconnect" });
    worker.port.close();
  };
  const unavailable = () => {
    if (closed) return;
    close();
    options.onUnavailable();
  };
  scheduleHandshake();
  worker.onerror = unavailable;
  worker.port.onmessageerror = unavailable;
  worker.port.onmessage = ({ data }: MessageEvent<LiveBatch | { type: "ready" }>) => {
    if (closed) return;
    ready = true;
    clearTimeout(timeout);
    if (data.type === "batch" && !document.hidden) options.onBatch(data);
  };
  worker.port.start();
  worker.port.postMessage({ type: "subscribe", ledgersCursor: options.ledgersCursor,
    transactionsCursor: options.transactionsCursor, visible: !document.hidden });
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", close);
  return close;
}
