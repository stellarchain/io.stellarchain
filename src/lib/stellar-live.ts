import type { Horizon } from "@stellar/stellar-sdk";
import { currentExplorerEpoch } from "./network-epoch-client";

// Change the URL and name together when rolling out a new worker projection.
const LIVE_WORKER_VERSION = 11;

export interface LiveBatch {
  type: "batch";
  ledgers: Horizon.ServerApi.LedgerRecord[];
  ledgerState: "connecting" | "live" | "reconnecting";
  lastLedgerAt: number;
  received: number;
}

export type LiveUnavailableReason = "unsupported" | "worker_error" | "handshake_timeout" | "worker_init_failed" | "worker_script_error" | "worker_message_error";

/** Follows closed ledgers through the origin's shared worker. Returns the function that stops it. */
export function connectStellarLive(options: {
  ledgersCursor: string;
  onBatch: (batch: LiveBatch) => void;
  onUnavailable: (reason: LiveUnavailableReason, errorLine?: number) => void;
}) {
  // Unsupported or blocked workers use finite polling instead of opening more SSEs.
  if (typeof SharedWorker === "undefined") {
    options.onUnavailable("unsupported");
    return () => {};
  }
  let worker: SharedWorker;
  try {
    const epoch = currentExplorerEpoch();
    worker = new SharedWorker(`/stellar-live-worker.js?v=${LIVE_WORKER_VERSION}${epoch ? `&epoch=${epoch}` : ""}`, {
      name: `stellarchain-live-v${LIVE_WORKER_VERSION}${epoch ? `-${epoch}` : ""}`,
    });
  } catch {
    options.onUnavailable("worker_init_failed");
    return () => {};
  }
  let closed = false;
  let ready = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const scheduleHandshake = () => {
    clearTimeout(timeout);
    if (ready || document.hidden) return;
    timeout = setTimeout(() => {
      if (!ready && !document.hidden) unavailable("handshake_timeout");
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
  const unavailable = (reason: LiveUnavailableReason, errorLine?: number) => {
    if (closed) return;
    close();
    options.onUnavailable(reason, errorLine);
  };
  scheduleHandshake();
  worker.onerror = (event) => {
    // Script-load failures report lineno 0; runtime exceptions carry the line inside stellar-live-worker.js.
    const line = typeof event?.lineno === "number" && Number.isInteger(event.lineno) && event.lineno >= 0 && event.lineno <= 100_000
      ? event.lineno : undefined;
    unavailable("worker_script_error", line);
  };
  worker.port.onmessageerror = () => unavailable("worker_message_error");
  worker.port.onmessage = ({ data }: MessageEvent<LiveBatch | { type: "ready" }>) => {
    if (closed) return;
    ready = true;
    clearTimeout(timeout);
    if (data.type === "batch" && !document.hidden) options.onBatch(data);
  };
  worker.port.start();
  worker.port.postMessage({ type: "subscribe", ledgersCursor: options.ledgersCursor, visible: !document.hidden });
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", close);
  return close;
}
