import { mainnetUrl } from "./browser-monitoring-location";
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
export const workflowStages = {
  decompiler: ["startup", "processing", "timeout", "invalid_result"],
  evidence_download: ["build", "download"],
  account_statement: ["read", "build", "download"],
} as const;
export const errorTypes = ["TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "AggregateError"] as const;
export const poorVitalThresholds = { LCP: 4000, INP: 500, CLS: 250 } as const;
export const maxVitalValue = 1_000_000;
export const frameworkErrorDigest = /^[1-9]\d{0,9}$/;

export type QueryImpactState = typeof queryImpactStates[number];
export type Workflow = keyof typeof workflowStages;
export type WorkflowStage = typeof workflowStages[Workflow][number];
export type WebVital = keyof typeof poorVitalThresholds;
type WebVitalSignal = { metric: WebVital; value: number } & (
  { name: "poor_web_vital"; sampleKey?: string } | { name: "web_vital_sample"; sampleKey: string }
);
type ErrorDetails = {
  error_type?: typeof errorTypes[number];
  react_code?: number;
  digest?: string;
  script?: string;
  line?: number;
  column?: number;
};

export function webVitalSignal(name: string, value: number, sampleKey?: string): WebVitalSignal | undefined {
  if (name !== "LCP" && name !== "INP" && name !== "CLS") return;
  if (!Number.isFinite(value) || value < 0) return;
  const rounded = Math.ceil(value * (name === "CLS" ? 1000 : 1));
  if (rounded > maxVitalValue) return;
  if (rounded > poorVitalThresholds[name]) return { name: "poor_web_vital", metric: name, value: rounded, sampleKey };
  if (sampleKey) return { name: "web_vital_sample", metric: name, value: rounded, sampleKey };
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
  // Read only the first application frame. Never transmit the stack or error message.
  const frame = typeof stack === "string" ? stack.slice(0, 4096)
    .match(/(?:^|\n)[^\n]*?[\s(@](https:\/\/stellarchain\.io\/_next\/static\/[^\s():]+):(\d{1,7}):(\d{1,7})(?=[)\s]|$)/) : undefined;
  const script = frame && monitoringScript(frame[1]);
  const line = Number(frame?.[2]);
  const column = Number(frame?.[3]);
  return {
    ...(errorType && { error_type: errorType }),
    ...(react && { react_code: Number(react) }),
    ...(digest && { digest }),
    ...(script && script.length <= 384 && {
      script,
      ...(line <= 1_000_000 && { line }),
      ...(column <= 1_000_000 && { column }),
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
  | { name: "live_feed"; state: typeof liveFeedStates[number]; duration?: number }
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
