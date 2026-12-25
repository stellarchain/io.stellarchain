import { mainnetUrl, MONITORING_ORIGIN } from "./browser-monitoring-location";
import { readOrionReadFailure } from "./orion-read-failure";

const orionResources = new Set([
  "accounts", "assets", "cex", "claimable_balances", "contracts", "effects", "fee_stats", "ledgers",
  "liquidity_pools", "markets", "network", "operations", "order_book", "payments", "settings",
  "statistics", "trade_aggregations", "trades", "transactions", "validators",
]);

export function monitoringScript(href: string): string | undefined {
  const url = mainnetUrl(href);
  if (url && /^\/_next\/static\/(?:[\w-]+\/)*[\w.-]+\.js$/.test(url.pathname)) return url.origin + url.pathname;
}

export function monitoringStylesheet(href: string): string | undefined {
  const url = mainnetUrl(href);
  if (url && /^\/_next\/static\/(?:[\w-]+\/)*[\w.-]+\.css$/.test(url.pathname)) return url.origin + url.pathname;
}

export const queryImpactStates = ["blocked", "stale", "recovered", "slow"] as const;
export const liveFeedStates = ["stalled", "recovered", "snapshot_fallback", "initial_snapshot_failed", "initial_snapshot_recovered"] as const;
// "worker_error" kept for in-flight pre-split clients; new clients emit the specific sub-reasons.
export const liveFeedReasons = ["unsupported", "worker_error", "handshake_timeout", "worker_init_failed", "worker_script_error", "worker_message_error"] as const;
export const workflowStages = {
  decompiler: ["startup", "processing", "timeout", "invalid_result"],
  evidence_download: ["build", "download"],
  account_statement: ["read", "build", "download"],
} as const;
export const domExceptionNames = ["NotFoundError", "InvalidStateError", "SecurityError", "DataError", "EncodingError", "QuotaExceededError"] as const;
export const errorTypes = ["TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "AggregateError", ...domExceptionNames] as const;
export const poorVitalThresholds = { LCP: 4000, INP: 500, CLS: 250 } as const;
export const maxVitalValue = 1_000_000;
export const frameworkErrorDigest = /^[1-9]\d{0,9}$/;

export type LiveFeedReason = typeof liveFeedReasons[number];
export type QueryImpactState = typeof queryImpactStates[number];
export type Workflow = keyof typeof workflowStages;
export type WorkflowStage = typeof workflowStages[Workflow][number];
export type WebVital = keyof typeof poorVitalThresholds;
type WebVitalTiming = { ttfb_ms?: number; req_start_ms?: number; resp_wait_ms?: number };
type WebVitalSignal = { metric: WebVital; value: number; ttfb_ms?: number; req_start_ms?: number; resp_wait_ms?: number } & (
  { name: "poor_web_vital"; sampleKey?: string } | { name: "web_vital_sample"; sampleKey: string }
);
type ErrorDetails = {
  error_type?: typeof errorTypes[number];
  react_code?: number;
  digest?: string;
  script?: string;
  line?: number;
  column?: number;
  frames?: string;
};

export function webVitalSignal(name: string, value: number, sampleKey?: string, timing?: WebVitalTiming): WebVitalSignal | undefined {
  if (name !== "LCP" && name !== "INP" && name !== "CLS") return;
  if (!Number.isFinite(value) || value < 0) return;
  const rounded = Math.ceil(value * (name === "CLS" ? 1000 : 1));
  if (rounded > maxVitalValue) return;
  const ttfb = name === "LCP" && timing?.ttfb_ms !== undefined && Number.isFinite(timing.ttfb_ms) && timing.ttfb_ms >= 0 && timing.ttfb_ms <= rounded
    ? Math.round(timing.ttfb_ms) : undefined;
  const reqStart = ttfb !== undefined && timing?.req_start_ms !== undefined && Number.isFinite(timing.req_start_ms) && timing.req_start_ms >= 0 && timing.req_start_ms <= ttfb
    ? Math.round(timing.req_start_ms) : undefined;
  const respWait = ttfb !== undefined && timing?.resp_wait_ms !== undefined && Number.isFinite(timing.resp_wait_ms) && timing.resp_wait_ms >= 0 && timing.resp_wait_ms <= ttfb
    ? Math.round(timing.resp_wait_ms) : undefined;
  const timingFields = ttfb !== undefined ? {
    ttfb_ms: ttfb,
    ...(reqStart !== undefined && { req_start_ms: reqStart }),
    ...(respWait !== undefined && { resp_wait_ms: respWait }),
  } : {};
  if (rounded > poorVitalThresholds[name]) {
    return { name: "poor_web_vital", metric: name, value: rounded, sampleKey, ...timingFields };
  }
  if (sampleKey) return { name: "web_vital_sample", metric: name, value: rounded, sampleKey, ...timingFields };
}

const frameLinePattern = /^(\/_next\/static\/(?:[\w-]+\/)*[\w.-]+\.js):(\d{1,7}):(\d{1,7})$/;

/** Validates and decodes the bounded "path:line:col; ..." frame list shared with the collector. */
export function parseMonitoringFrames(value: string): Array<{ path: string; line: number; column: number }> | undefined {
  if (typeof value !== "string" || !value.length || value.length > 384) return;
  const parts = value.split("; ");
  if (parts.length > 3) return;
  const out: Array<{ path: string; line: number; column: number }> = [];
  for (const part of parts) {
    const match = frameLinePattern.exec(part);
    if (!match) return;
    const line = Number(match[2]), column = Number(match[3]);
    if (line > 1_000_000 || column > 1_000_000) return;
    out.push({ path: match[1], line, column });
  }
  return out;
}

export function readFrameworkErrorDigest(error: unknown) {
  try {
    if (error && typeof error === "object" && "digest" in error) {
      const { digest } = error;
      if (typeof digest === "string" && frameworkErrorDigest.test(digest)) return digest;
    }
  } catch { /* A thrown value may itself have a throwing getter. */ }
}

export function appErrorDetails(error: unknown): ErrorDetails {
  if (!(error instanceof Error)) return {};
  let name: unknown, message: unknown, stack: unknown;
  try { ({ name, message, stack } = error); }
  catch { return {}; }
  const errorType = errorTypes.find(type => type === name);
  const digest = readFrameworkErrorDigest(error);
  const react = typeof message === "string" && /^Minified React error #([1-9]\d{0,2})(?=;|\.|$)/.exec(message)?.[1];
  // Up to three validated static-chunk frames (path, line and column only) so React-internal
  // throw sites do not hide the calling application component. Never transmit raw stacks or messages.
  const matches = typeof stack === "string"
    ? stack.slice(0, 4096).matchAll(/(?:^|\n)[^\n]*?[\s(@](https:\/\/stellarchain\.io\/_next\/static\/[^\s():]+):(\d{1,7}):(\d{1,7})(?=[)\s]|$)/g)
    : [];
  const entries: string[] = [];
  let script: string | undefined, line: number | undefined, column: number | undefined;
  for (const match of matches) {
    if (entries.length >= 3) break;
    const valid = monitoringScript(match[1]);
    const l = Number(match[2]), c = Number(match[3]);
    if (!valid || valid.length > 384 || l > 1_000_000 || c > 1_000_000) continue;
    if (!script) { script = valid; line = l; column = c; }
    const entry = `${valid.slice(MONITORING_ORIGIN.length)}:${l}:${c}`;
    if ([...entries, entry].join("; ").length <= 384) entries.push(entry);
  }
  return {
    ...(errorType && { error_type: errorType }),
    ...(react && { react_code: Number(react) }),
    ...(digest && { digest }),
    ...(script && script.length <= 384 && {
      script,
      ...(line !== undefined && line <= 1_000_000 && { line }),
      ...(column !== undefined && column <= 1_000_000 && { column }),
      ...(entries.length && { frames: entries.join("; ") }),
    }),
  };
}

export type ReadOutcome = "rate_limited" | "http_error" | "timeout" | "network_error" | "invalid_payload" | "history_boundary";

export type ReadFailureContext = {
  status?: number;
  duration?: number;
  ray?: string | null;
  relayFailure?: string | null;
};

export type BrowserSignal =
  | { name: "browser_event"; event: Event }
  | { name: "orion_read_failed"; path: string; outcome: ReadOutcome; context?: ReadFailureContext }
  | { name: "query_impact"; path: string; state: QueryImpactState; context?: ReadFailureContext }
  | WebVitalSignal
  | { name: "workflow_failed"; workflow: Workflow; stage: WorkflowStage; duration?: number }
  | { name: "live_feed"; state: typeof liveFeedStates[number]; duration?: number; reason?: LiveFeedReason; error_line?: number }
  | { name: "script_load_attempt_failed"; script: string }
  | { name: "stylesheet_load_failed"; stylesheet: string }
  | { name: "browser_error"; kind: "script_error" | "unhandled_rejection"; error: unknown;
      script?: string; line?: number; column?: number };

export function readFailureAttributes(path: string, outcome: ReadOutcome, context: ReadFailureContext = {}): Record<string, string> | undefined {
  const url = mainnetUrl(path);
  if (!url) return;
  const pathname = url.pathname.replace(/^\/api\/orion(?=\/|$)/, "");
  const resource = /^\/prices\/cex\/(?:latest|candles)$/.test(pathname) ? "cex" : pathname.split("/")[1] || "root";
  if (resource !== "root" && !orionResources.has(resource)) return;
  const { status, duration, ray } = context;
  const relayFailure = readOrionReadFailure(context.relayFailure);
  return {
    resource, outcome,
    ...(status !== undefined && Number.isInteger(status) && status >= 100 && status <= 599 && { http_status: String(status) }),
    ...(duration !== undefined && Number.isFinite(duration) && duration >= 0 && { duration_ms: String(Math.round(duration)) }),
    ...(ray && /^[a-f0-9]{16,32}-[a-z]{3}$/i.test(ray) && { cf_ray: ray }),
    ...(relayFailure && { relay_failure: relayFailure }),
  };
}
