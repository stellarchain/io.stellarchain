import { IS_MAINNET } from "./orion-origin.mjs";
import { MONITORING_ORIGIN, monitoringPage } from "./browser-monitoring-location";
import type {
  BrowserSignal, QueryImpactState, ReadFailureContext, ReadOutcome, Workflow, WorkflowStage,
} from "./browser-monitoring-policy";

const browserMonitoringEnabled = IS_MAINNET && process.env.NODE_ENV === "production" &&
  typeof window !== "undefined" && window.location.origin === MONITORING_ORIGIN;
const pendingLimit = 12;

type RecordedSignal = { signal: BrowserSignal; sourcePage: string };
let publish: ((recorded: RecordedSignal) => void) | undefined;
let nextTransportAttempt = 0;
const pending: RecordedSignal[] = [];

export function browserMonitoringPage(): string | null {
  if (!browserMonitoringEnabled) return null;
  return monitoringPage(window.location.pathname) ?? null;
}

export function recordBrowserSignal(signal: BrowserSignal, sourcePage?: string | null) {
  const current = browserMonitoringPage();
  const page = sourcePage === undefined ? current : sourcePage;
  if (!current || !page) return;
  const item = { signal, sourcePage: page };
  if (publish) { publish(item); return; }
  if (Date.now() < nextTransportAttempt || pending.length >= pendingLimit) return;
  pending.push(item);
  if (pending.length !== 1) return;
  void import("./browser-error-transport").then(({ sendBrowserError }) => {
    publish = sendBrowserError;
    for (const queued of pending.splice(0)) sendBrowserError(queued);
  }).catch(() => {
    pending.length = 0;
    // A failed lazy chunk should not permanently blind this page.
    nextTransportAttempt = Date.now() + 10_000;
  });
}

export function reportOrionRead(path: string, outcome: ReadOutcome, context?: ReadFailureContext, sourcePage?: string | null) {
  recordBrowserSignal({ name: "orion_read_failed", path, outcome, context }, sourcePage);
}

export function reportQueryImpact(path: string, state: QueryImpactState, context?: ReadFailureContext, sourcePage?: string | null) {
  recordBrowserSignal({ name: "query_impact", path, state, context }, sourcePage);
}

export function reportWorkflowFailure(workflow: Workflow, stage: WorkflowStage, duration?: number) {
  recordBrowserSignal({ name: "workflow_failed", workflow, stage, duration });
}

export function reportLiveFeed(
  state: Extract<BrowserSignal, { name: "live_feed" }>["state"],
  duration?: number,
  reason?: Extract<BrowserSignal, { name: "live_feed" }>["reason"],
  errorLine?: number,
) {
  const line = (reason === "worker_error" || reason === "worker_script_error") && errorLine !== undefined && Number.isInteger(errorLine) && errorLine >= 0 && errorLine <= 100_000 ? errorLine : undefined;
  recordBrowserSignal({ name: "live_feed", state, duration, reason, ...(line !== undefined && { error_line: line }) });
}

if (browserMonitoringEnabled) {
  window.__stellarConnectBrowserMonitor?.(event => recordBrowserSignal({ name: "browser_event", event }));
}
