import { ANALYTICS_ORIGIN } from "./site-analytics";
import { readOrionReadFailure } from "./orion-read-failure";

const pages = new Set([
  "accounts", "analytics", "assets", "claimable-balances", "contracts", "convert", "directory", "effects",
  "ledgers", "liquidity-pools", "markets", "network", "operations", "payments", "pools", "resources",
  "rich-list", "transactions", "validators",
]);
const orionResources = new Set([
  "accounts", "assets", "cex", "claimable_balances", "contracts", "effects", "fee_stats", "ledgers",
  "liquidity_pools", "markets", "network", "operations", "order_book", "payments", "settings",
  "statistics", "trade_aggregations", "trades", "transactions", "validators",
]);

function mainnetUrl(href: string): URL | undefined {
  try {
    const url = new URL(href, ANALYTICS_ORIGIN);
    if (url.origin === ANALYTICS_ORIGIN && !url.username && !url.password) return url;
  } catch { /* Ignore unsupported URL forms. */ }
}

export function monitoringPage(href: string): string | undefined {
  const url = mainnetUrl(href);
  if (!url) return;
  const section = url.pathname.split("/")[1];
  if (!section || pages.has(section)) return `${ANALYTICS_ORIGIN}/${section}`;
}

export function monitoringScript(href: string): string | undefined {
  const url = mainnetUrl(href);
  if (url && /^\/_next\/static\/(?:[\w-]+\/)*[\w.-]+\.js$/.test(url.pathname)) return url.origin + url.pathname;
}

export type ReadOutcome = "rate_limited" | "http_error" | "timeout" | "network_error" | "invalid_payload" | "history_boundary";

export type ReadFailureContext = {
  status?: number;
  duration?: number;
  ray?: string | null;
  relayFailure?: string | null;
};

export type BrowserSignal =
  | { name: "orion_read_failed"; path: string; outcome: ReadOutcome; context?: ReadFailureContext }
  | { name: "live_feed"; state: "stalled" | "recovered" | "snapshot_fallback"; duration?: number }
  | { name: "script_load_attempt_failed"; script: string }
  | { name: "browser_error"; kind: "script_error" | "unhandled_rejection"; error: unknown;
      script?: string; line?: number; column?: number };

export function readFailureAttributes(path: string, outcome: ReadOutcome, context: ReadFailureContext = {}): Record<string, string> | undefined {
  const url = mainnetUrl(path);
  if (!url) return;
  const resource = url.pathname.replace(/^\/api\/orion(?=\/|$)/, "").split("/")[1] || "root";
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
