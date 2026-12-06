import { monitoringPage, monitoringScript, readFailureAttributes, type BrowserSignal } from "./browser-monitoring-policy";

const errorPath = "/api/telemetry/browser";
// Keep even a batch of maximum-length script reports under the 8 KiB relay limit.
const batchSize = 12;
const batchesPerMinute = 6;

type Report = { name: BrowserSignal["name"]; page: string } & Record<string, string | number>;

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

function project(signal: BrowserSignal, page: string): Report | undefined {
  const { name } = signal;
  if (name === "orion_read_failed") {
    const attrs = readFailureAttributes(signal.path, signal.outcome, {
      ...signal.context, duration: validDuration(signal.context?.duration),
    });
    if (attrs) return { name, page, ...attrs };
  } else if (name === "live_feed") {
    const duration = validDuration(signal.duration);
    return { name, page, state: signal.state, ...(duration !== undefined && { duration_ms: String(Math.round(duration)) }) };
  } else if (name === "script_load_attempt_failed") {
    const script = safeScript(signal.script);
    if (script) return { name, page, script };
  } else {
    if (signal.error instanceof Error && signal.error.name === "ChunkLoadError") {
      const chunk = /^Failed to load chunk (?:\/_next\/)?(static\/chunks\/[\w/.-]+\.js)(?=[?\s]|$)/.exec(signal.error.message)?.[1];
      const script = chunk && safeScript(`/_next/${chunk}`);
      return { name, page, kind: "chunk_load_failed", ...(script && { script }) };
    }
    const script = safeScript(signal.script);
    return {
      name, page, kind: signal.kind, ...(script && { script }),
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
    body: JSON.stringify({ reports }),
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => { /* Monitoring cannot interrupt the explorer. */ });
}

window.addEventListener("pagehide", flush);

export function sendBrowserError({ signal, section }: { signal: BrowserSignal; section: string }) {
  const page = monitoringPage(`/${section}`);
  if (!page) return;
  const report = project(signal, page);
  if (!report) return;
  const now = Date.now();
  if (now - budgetStart >= 60_000) {
    budgetStart = now;
    sentBatches = 0;
    seen.clear();
  }
  if (sentBatches >= batchesPerMinute || pending.length >= batchSize) return;
  // Keep the first diagnostic sample and coalesce repeats with different rays or durations.
  const signature = JSON.stringify(report, (key, value: unknown) => key === "cf_ray" || key === "duration_ms" ? undefined : value);
  if (seen.has(signature)) return;
  seen.add(signature);
  pending.push(report);
  if (flushTimer === undefined) flushTimer = window.setTimeout(flush, 250);
}
