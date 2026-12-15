import { isIP } from "node:net";
import { MONITORING_ORIGIN, monitoredSections } from "./browser-monitoring-location";
import { fetchWithoutRedirects } from "./provider-fetch";

// Construct every possible destination page locally. No visitor URL is parsed or forwarded.
const pages = new Map(["/", ...monitoredSections.map(name => "/" + name)].map(path => [path, MONITORING_ORIGIN + path]));
const reply = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

// Per Worker instance. Only the deadline survives a throttled request.
let resumeAt = 0;

export async function relayPageView(request: Request, permit: ((key: string) => Promise<boolean>) | undefined, fetcher = fetch) {
  if (request.method !== "POST") return reply(405);
  const headers = request.headers;
  const peer = headers.get("cf-connecting-ip");
  if (request.url !== MONITORING_ORIGIN + "/api/telemetry/page" || headers.get("origin") !== MONITORING_ORIGIN ||
      headers.get("sec-fetch-site") !== "same-origin" || !peer || !isIP(peer)) return reply(403);
  if (headers.get("dnt") === "1" || headers.get("sec-gpc") === "1") return reply(204);
  // Cached clients used this field for record views. Do not mix them into landing counts.
  if (headers.has("x-page-section")) return reply(204);
  const page = pages.get(headers.get("x-public-page") ?? "");
  if (!page || headers.has("referer") || headers.has("cookie") || headers.has("authorization") ||
      (headers.get("content-length") ?? "0") !== "0" || headers.has("transfer-encoding")) return reply(400);

  if (Date.now() < resumeAt) return reply(429);
  if (!permit) return reply(503);
  try {
    if (!await permit("page:" + peer)) return reply(429);
  } catch { return reply(503); }

  try {
    const response = await fetchWithoutRedirects(fetcher, "https://stats.co/api/event", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(3_000),
      headers: {
        "content-type": "application/json; charset=utf-8", "user-agent": "StellarChain",
        // Workers can supply the original IP even on a new subrequest. Use a fixed TEST-NET address.
        "cf-connecting-ip": "192.0.2.1", "x-real-ip": "192.0.2.1", "x-forwarded-for": "192.0.2.1",
      },
      body: JSON.stringify({ page, referrer: "", screen_resolution: "" }),
    });
    void response.body?.cancel().catch(() => {});
    if (response.status === 429) {
      const retry = response.headers.get("retry-after");
      const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : 0;
      resumeAt = Math.max(resumeAt, Date.now() + (delay || 60_000));
      return reply(429);
    }
    return reply(response.ok ? 204 : 502);
  } catch { return reply(502); }
}
