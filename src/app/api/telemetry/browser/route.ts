import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createBrowserErrorLogRelay } from "@/lib/browser-error-log-relay";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";

const relay = createBrowserErrorLogRelay();

function isRateLimiter(value: unknown): value is { limit(input: { key: string }): Promise<unknown> } {
  return Boolean(value && typeof value === "object" && "limit" in value && typeof value.limit === "function");
}

function cloudflareBindings(): Record<string, unknown> {
  try { return { ...getCloudflareContext().env }; }
  catch { return {}; }
}

export async function POST(request: Request) {
  if (!IS_MAINNET) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const { BROWSER_ERROR_RATE_LIMITER: limiter, GRAFANA_LOGS_URL, GRAFANA_LOGS_USER, GRAFANA_LOGS_TOKEN } = cloudflareBindings();
  return relay(request, {
    config: {
      GRAFANA_LOGS_URL: typeof GRAFANA_LOGS_URL === "string" ? GRAFANA_LOGS_URL : undefined,
      GRAFANA_LOGS_USER: typeof GRAFANA_LOGS_USER === "string" ? GRAFANA_LOGS_USER : undefined,
      GRAFANA_LOGS_TOKEN: typeof GRAFANA_LOGS_TOKEN === "string" ? GRAFANA_LOGS_TOKEN : undefined,
    },
    permit: isRateLimiter(limiter) ? async key => {
      const decision = await limiter.limit({ key });
      return Boolean(decision && typeof decision === "object" && "success" in decision && decision.success === true);
    } : undefined,
  });
}
