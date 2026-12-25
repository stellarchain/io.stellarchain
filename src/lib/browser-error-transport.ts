import {
  appErrorDetails, monitoringScript, monitoringStylesheet, readFailureAttributes,
  type BrowserSignal,
} from "./browser-monitoring-policy";
import { isMonitoringPage, MONITORING_ORIGIN, monitoringPage } from "./browser-monitoring-location";

const errorPath = "/api/telemetry/browser";
// Keep even a batch of maximum-length script reports under the 8 KiB relay limit.
const batchSize = 6;
const batchesPerMinute = 6;
const release = process.env.NEXT_PUBLIC_EXPLORER_RELEASE;
const build = release && /^[a-f0-9]{7,40}$/.test(release) ? { release } : {};

type Diagnostic = Exclude<BrowserSignal, { name: "browser_event" }>;
type Report = { name: Diagnostic["name"]; page: string } & Record<string, string | number | boolean>;

let flushTimer: number | undefined;
let budgetStart = 0;
let sentBatches = 0;
const pending: Report[] = [];
const seen = new Set<string>();

function validDuration(value?: number): number | undefined {
  if (value !== undefined && Number.isFinite(value) && value >= 0 && value <= 999_999_999_999_999) return value;
}

function validCoordinate(value?: number): value is number {
  return value !== undefined && Number.isInteger(value) && value >= 0 && value <= 1_000_000;
}

function safeScript(value?: string): string | undefined {
  const script = value && monitoringScript(value);
  if (script && script.length <= 384) return script;
}

function classifyBrowserEvent(event: Event): Diagnostic | undefined {
  if (event instanceof ErrorEvent) {
    if (event.filename && !event.filename.startsWith(MONITORING_ORIGIN + "/")) return;
    if (!event.filename && event.message === "Script error.") return;
    return { name: "browser_error", kind: "script_error", error: event.error, script: event.filename,
      line: event.lineno, column: event.colno };
  }
  if (event instanceof PromiseRejectionEvent) {
    return { name: "browser_error", kind: "unhandled_rejection", error: event.reason };
  }
  if (event.target instanceof HTMLScriptElement && event.target.src.startsWith(MONITORING_ORIGIN + "/_next/static/")) {
    return { name: "script_load_attempt_failed", script: event.target.src };
  }
  if (event.target instanceof HTMLLinkElement && event.target.rel === "stylesheet") {
    return { name: "stylesheet_load_failed", stylesheet: event.target.href };
  }
}

function project(signal: Diagnostic, page: string): Report | undefined {
  const { name } = signal;
  if (name === "orion_read_failed") {
    const attrs = readFailureAttributes(signal.path, signal.outcome, {
      ...signal.context, duration: validDuration(signal.context?.duration),
    });
    if (attrs) return { name, page, ...attrs };
  } else if (name === "query_impact") {
    const attrs = readFailureAttributes(signal.path, "http_error", {
      ...signal.context, duration: validDuration(signal.context?.duration),
    });
    if (attrs) {
      const { resource, http_status, duration_ms, cf_ray, relay_failure } = attrs;
      const context = { resource, http_status, duration_ms, cf_ray, relay_failure };
      return { name, page, state: signal.state, ...context };
    }
  } else if (name === "poor_web_vital" || name === "web_vital_sample") {
    return {
      name, page, metric: signal.metric, value: signal.value, ...(signal.sampleKey && { sampled: true }),
      ...(signal.ttfb_ms === undefined ? {} : { ttfb_ms: signal.ttfb_ms }),
      ...(signal.req_start_ms === undefined ? {} : { req_start_ms: signal.req_start_ms }),
      ...(signal.resp_wait_ms === undefined ? {} : { resp_wait_ms: signal.resp_wait_ms }),
    };
  } else if (name === "workflow_failed") {
    const duration = validDuration(signal.duration);
    return { name, page, workflow: signal.workflow, stage: signal.stage, ...(duration !== undefined && { duration_ms: String(Math.round(duration)) }) };
  } else if (name === "live_feed") {
    const duration = validDuration(signal.duration);
    return { name, page, state: signal.state, ...(duration !== undefined && { duration_ms: String(Math.round(duration)) }),
      ...(signal.reason && { reason: signal.reason }),
      ...(signal.error_line !== undefined && { error_line: signal.error_line }) };
  } else if (name === "script_load_attempt_failed") {
    const script = safeScript(signal.script);
    if (script) return { name, page, script };
  } else if (name === "stylesheet_load_failed") {
    const stylesheet = monitoringStylesheet(signal.stylesheet);
    if (stylesheet && stylesheet.length <= 384) return { name, page, stylesheet };
  } else {
    if (signal.error instanceof Error && signal.error.name === "ChunkLoadError") {
      const chunk = /^Failed to load chunk (?:\/_next\/)?(static\/chunks\/[\w/.-]+\.js)(?=[?\s]|$)/.exec(signal.error.message)?.[1];
      const script = chunk && safeScript(`/_next/${chunk}`);
      return { name, page, kind: "chunk_load_failed", ...(script && { script }) };
    }
    const script = safeScript(signal.script);
    return {
      name, page, kind: signal.kind, ...appErrorDetails(signal.error), ...(script && { script }),
      ...(validCoordinate(signal.line) && { line: signal.line }),
      ...(validCoordinate(signal.column) && { column: signal.column }),
    };
  }
}

function flush() {
  window.clearTimeout(flushTimer);
  flushTimer = undefined;
  const reports = pending.splice(0);
  if (!reports.length || !monitoringPage(window.location.pathname)) return;
  sentBatches++;
  void fetch(errorPath, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reports, ...build }),
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => { /* Monitoring cannot interrupt the explorer. */ });
}

window.addEventListener("pagehide", flush);

export function sendBrowserError({ signal, sourcePage }: { signal: BrowserSignal; sourcePage: string }) {
  if (!isMonitoringPage(sourcePage)) return;
  let report: Report | undefined;
  // Rejections can carry arbitrary objects, including throwing property accessors.
  try {
    const diagnostic = signal.name === "browser_event" ? classifyBrowserEvent(signal.event) : signal;
    if (diagnostic) report = project(diagnostic, sourcePage);
  } catch { return; }
  if (!report) return;
  const now = Date.now();
  if (now - budgetStart >= 60_000) {
    budgetStart = now;
    sentBatches = 0;
    seen.clear();
  }
  if (sentBatches >= batchesPerMinute || pending.length >= batchSize) return;
  const performanceSample = report.name === "poor_web_vital" || report.name === "web_vital_sample" ||
    (report.name === "query_impact" && report.state === "slow");
  if (performanceSample && (sentBatches >= batchesPerMinute - 2 || pending.length >= batchSize - 2)) return;
  // Keep the first diagnostic sample and coalesce repeats with different rays or durations.
  // Next's metric key is local only. It keeps distinct navigations with equal
  // values (such as CLS=0) in the sample without identifying them in storage.
  const sampleKey = (signal.name === "poor_web_vital" || signal.name === "web_vital_sample") && signal.sampleKey;
  const signature = sampleKey ? `vital:${report.metric}:${sampleKey}` : JSON.stringify(report,
    (key, value: unknown) => key === "cf_ray" || key === "duration_ms" ? undefined : value);
  if (seen.has(signature)) return;
  seen.add(signature);
  pending.push(report);
  if (document.visibilityState === "hidden") flush();
  else if (flushTimer === undefined) flushTimer = window.setTimeout(flush, 250);
}
