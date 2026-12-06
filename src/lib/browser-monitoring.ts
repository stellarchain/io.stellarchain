import { IS_MAINNET } from "./orion-origin.mjs";
import type { BrowserSignal, ReadFailureContext, ReadOutcome } from "./browser-monitoring-policy";
import { analyticsAllowed, ANALYTICS_ORIGIN } from "./site-analytics";

const browserMonitoringEnabled = IS_MAINNET && process.env.NODE_ENV === "production";
const pendingLimit = 12;

type RecordedSignal = { signal: BrowserSignal; section: string };
let publish: ((recorded: RecordedSignal) => void) | undefined;
let starting = false;
const pending: RecordedSignal[] = [];

function record(signal: BrowserSignal) {
  if (!browserMonitoringEnabled || typeof window === "undefined") return;
  const { origin, pathname } = window.location;
  if (!analyticsAllowed(origin, pathname)) return;
  const item = { signal, section: pathname.split("/", 2)[1] };
  if (publish) { publish(item); return; }
  if (pending.length >= pendingLimit) return;
  pending.push(item);
  if (pending.length !== 1) return;
  void import("./browser-error-transport").then(({ sendBrowserError }) => {
    publish = sendBrowserError;
    for (const queued of pending.splice(0)) sendBrowserError(queued);
  }).catch(() => {
    publish = () => {};
    pending.length = 0;
  });
}

export function reportOrionRead(path: string, outcome: ReadOutcome, context?: ReadFailureContext) {
  record({ name: "orion_read_failed", path, outcome, context });
}

export function reportLiveFeed(state: Extract<BrowserSignal, { name: "live_feed" }>["state"], duration?: number) {
  record({ name: "live_feed", state, duration });
}

function captureError(event: Event) {
  if (event instanceof ErrorEvent) {
    record({ name: "browser_error", kind: "script_error", error: event.error, script: event.filename,
      line: event.lineno, column: event.colno });
  } else if (event.target instanceof HTMLScriptElement && event.target.src.startsWith(ANALYTICS_ORIGIN + "/_next/static/")) {
    // Turbopack may retry a failed resource before it reports a chunk error.
    record({ name: "script_load_attempt_failed", script: event.target.src });
  }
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

export function startBrowserMonitoring() {
  if (!browserMonitoringEnabled || starting || window.location.origin !== ANALYTICS_ORIGIN) return;
  starting = true;
  window.addEventListener("error", captureError, true);
  window.addEventListener("unhandledrejection", event => {
    record({ name: "browser_error", kind: "unhandled_rejection", error: event.reason });
  });
}
