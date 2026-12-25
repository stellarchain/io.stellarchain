import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createBrowserErrorLogRelay } from "@/lib/browser-error-log-relay";
import { rateLimiterBinding } from "@/lib/cloudflare-rate-limiter";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";

const relay = createBrowserErrorLogRelay();

function cloudflareBindings(): Record<string, unknown> {
  try { return { ...getCloudflareContext().env }; }
  catch { return {}; }
}

export async function POST(request: Request) {
  if (!IS_MAINNET) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  const { GRAFANA_LOGS_URL, GRAFANA_LOGS_USER, GRAFANA_LOGS_TOKEN, CF_VERSION_METADATA } = cloudflareBindings();
  const versionId = CF_VERSION_METADATA && typeof CF_VERSION_METADATA === "object" &&
    "id" in CF_VERSION_METADATA && typeof CF_VERSION_METADATA.id === "string" ? CF_VERSION_METADATA.id : undefined;
  return relay(request, {
    config: {
      GRAFANA_LOGS_URL: typeof GRAFANA_LOGS_URL === "string" ? GRAFANA_LOGS_URL : undefined,
      GRAFANA_LOGS_USER: typeof GRAFANA_LOGS_USER === "string" ? GRAFANA_LOGS_USER : undefined,
      GRAFANA_LOGS_TOKEN: typeof GRAFANA_LOGS_TOKEN === "string" ? GRAFANA_LOGS_TOKEN : undefined,
    },
    workerVersion: versionId,
    onObservation: observation => console.info(observation),
    onDeliveryFailure: failure => console.warn({ service: "browser-telemetry", event: "telemetry_delivery_failed", ...failure }),
    permit: rateLimiterBinding("BROWSER_ERROR_RATE_LIMITER"),
  });
}
