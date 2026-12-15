import { isIP } from "node:net";
import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { pageLabels } from "./page-counts";

const reply = (status: number) => new Response(null, {
  status, headers: { "cache-control": "no-store", ...(status === 429 ? { "retry-after": "60" } : {}) },
});

export async function relayPageView(
  request: Request,
  permit: ((key: string) => Promise<boolean>) | undefined,
  count: (label: string) => Promise<boolean>,
) {
  if (request.method !== "POST") return reply(405);
  const headers = request.headers;
  const peer = headers.get("cf-connecting-ip");
  if (request.url !== MONITORING_ORIGIN + "/api/telemetry/page" || headers.get("origin") !== MONITORING_ORIGIN ||
      headers.get("sec-fetch-site") !== "same-origin" || !peer || !isIP(peer)) return reply(403);
  if (headers.get("dnt") === "1" || headers.get("sec-gpc") === "1") return reply(204);
  // Cached clients predate the fixed route labels.
  if (headers.has("x-page-section")) return reply(204);
  const label = headers.get("x-public-page") ?? "";
  if (!pageLabels.includes(label) || headers.has("referer") || headers.has("cookie") || headers.has("authorization") ||
      (headers.get("content-length") ?? "0") !== "0" || headers.has("transfer-encoding")) return reply(400);

  if (!permit) return reply(503);
  try {
    if (!await permit("page:" + peer)) return reply(429);
    return reply(await count(label) ? 202 : 503);
  } catch { return reply(503); }
}
