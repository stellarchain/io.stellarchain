import { IS_MAINNET } from "./orion-origin.mjs";
import type { ReadFailureContext, ReadOutcome } from "./browser-monitoring-policy";
import { ANALYTICS_ORIGIN } from "./site-analytics";

const collector = process.env.NEXT_PUBLIC_FARO_URL;
const collectorReady = /^https:\/\/faro-collector-prod-gb-south-1\.grafana\.net\/collect\/[a-f0-9]{32}$/.test(collector ?? "");
export const browserMonitoringEnabled = IS_MAINNET && process.env.NODE_ENV === "production" && collectorReady;
const pendingLimit = 32;

export type BrowserSignal =
  | { name: "orion_read_failed"; path: string; outcome: ReadOutcome; context?: ReadFailureContext }
  | { name: "live_feed"; state: "first_ledger" | "stalled" | "recovered" | "snapshot_fallback"; duration?: number }
  | { name: "script_load_attempt_failed"; script: string }
  | { name: "browser_error"; kind: "script_error" | "chunk_load_failed" | "unhandled_rejection";
      script?: string; line?: number; column?: number };
export type RecordedSignal = BrowserSignal & { page: string };

let send: ((signal: RecordedSignal) => void) | undefined;
let starting = false;
let unavailable = false;
const pending: RecordedSignal[] = [];

function record(signal: BrowserSignal) {
  if (!browserMonitoringEnabled || unavailable || typeof window === "undefined" || window.location.origin !== ANALYTICS_ORIGIN) return;
  const item = { ...signal, page: window.location.pathname };
  if (!send) {
    if (pending.length < pendingLimit) pending.push(item);
    return;
  }
  try { send(item); } catch { /* Monitoring cannot interrupt the explorer. */ }
}

export function reportOrionRead(path: string, outcome: ReadOutcome, context?: ReadFailureContext) {
  if (browserMonitoringEnabled) record({ name: "orion_read_failed", path, outcome, context });
}

export function reportLiveFeed(state: Extract<BrowserSignal, { name: "live_feed" }>["state"], duration?: number) {
  if (browserMonitoringEnabled) record({ name: "live_feed", state, duration });
}

function captureError(event: Event) {
  if (event instanceof ErrorEvent) {
    if (captureChunkFailure(event.error)) return;
    record({ name: "browser_error", kind: "script_error", script: event.filename,
      line: event.lineno, column: event.colno });
  } else if (event.target instanceof HTMLScriptElement) {
    // Turbopack may retry a failed resource before it reports a chunk error.
    record({ name: "script_load_attempt_failed", script: event.target.src });
  }
}

function captureChunkFailure(error: unknown) {
  if (!(error instanceof Error) || error.name !== "ChunkLoadError") return false;
  const chunk = /^Failed to load chunk (?:\/_next\/)?(static\/chunks\/[\w/.-]+\.js)(?=[?\s]|$)/.exec(error.message)?.[1];
  record({ name: "browser_error", kind: "chunk_load_failed", script: chunk ? `/_next/${chunk}` : undefined });
  return true;
}

// Leave initial page resources ahead of optional telemetry code and beacons.
export function afterInitialLoad(callback: () => void) {
  let timer: number | undefined;
  const load = () => { timer = window.setTimeout(callback, 1_500); };
  if (document.readyState === "complete") load();
  else window.addEventListener("load", load, { once: true });
  return () => {
    window.removeEventListener("load", load);
    window.clearTimeout(timer);
  };
}

export function startBrowserMonitoring(loadFaro: (url: string) => Promise<(signal: RecordedSignal) => void>) {
  if (!browserMonitoringEnabled || !collector || starting || window.location.origin !== ANALYTICS_ORIGIN) return;
  starting = true;
  window.addEventListener("error", captureError, true);
  window.addEventListener("unhandledrejection", event => {
    if (!captureChunkFailure(event.reason)) record({ name: "browser_error", kind: "unhandled_rejection" });
  });

  afterInitialLoad(() => {
    void loadFaro(collector).then(publish => {
      send = publish;
      for (const signal of pending.splice(0)) publish(signal);
    }).catch(() => {
      unavailable = true;
      pending.length = 0;
    });
  });
}
