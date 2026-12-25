import { slowQueryDurationMs } from "./browser-monitoring-location";
import { orionEndpoint, orionReadLabels } from "./orion-endpoints";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";

const apiResources = [
  "alerts", "asset-logos", "contracts", "directory", "evidence", "federation", "network-epoch", "orion", "transaction-meta",
] as const;

export const monitoredApiResources: ReadonlySet<string> = new Set(apiResources);
type ApiRoute = `/api/${typeof apiResources[number]}` | "/api/contracts/read";
const observedMethods = new Set(["GET", "HEAD", "POST", "PATCH", "DELETE"]);
const baselineSampleRate = 0.01;

export function correlationFields(ray: string | string[] | null | undefined) {
  const release = process.env.NEXT_PUBLIC_EXPLORER_RELEASE;
  return {
    network: EXPLORER_NETWORK.id,
    ...(typeof ray === "string" && /^[a-f0-9]{16,32}-[a-z]{3}$/i.test(ray) && { cf_ray: ray }),
    ...(release && /^[a-f0-9]{7,40}$/.test(release) && { release }),
  };
}

export function observeApi<Context extends unknown[]>(
  route: ApiRoute,
  handle: (request: Request, ...context: Context) => Response | Promise<Response>,
) {
  return async (request: Request, ...context: Context): Promise<Response> => {
    if (process.env.NODE_ENV !== "production") return handle(request, ...context);
    const started = performance.now();
    const response = await handle(request, ...context);
    const duration = Math.round(performance.now() - started);
    const level = response.status >= 500 ? "error" : response.status === 429 ? "warn" : "info";
    const slow = response.status < 400 && duration >= slowQueryDurationMs;
    const sampleRate = level !== "info" || slow ? 1 : baselineSampleRate;
    const sampled = Math.random() < baselineSampleRate;
    if (sampleRate < 1 && !sampled) return response;
    const outcome = level === "error" ? "failed" : level === "warn" ? "rate_limited"
      : response.status >= 400 ? "client_error" : slow ? "slow" : "ok";

    const orionLabels = route === "/api/orion"
      ? (() => {
          const segments = new URL(request.url).pathname.slice("/api/orion".length).split("/").filter(Boolean);
          const endpoint = orionEndpoint(segments);
          return endpoint ? orionReadLabels(segments, endpoint) : {};
        })()
      : {};
    const event = {
      service: "explorer-api", event: "api_request", route, level, outcome,
      method: observedMethods.has(request.method) ? request.method : "OTHER",
      http_status: response.status, duration_ms: duration, sample_rate: sampleRate, sampled,
      ...orionLabels,
      ...correlationFields(request.headers.get("cf-ray")),
    };
    try { console[level](event); }
    catch { /* Diagnostics cannot change the API response. */ }
    return response;
  };
}
