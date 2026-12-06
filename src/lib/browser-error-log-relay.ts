import { isIP } from "node:net";
import { z } from "zod";
import { monitoringPage, monitoringScript, readFailureAttributes } from "./browser-monitoring-policy";
import { readOrionReadFailure } from "./orion-read-failure";
import { fetchWithoutRedirects } from "./provider-fetch";
import { ANALYTICS_ORIGIN } from "./site-analytics";

interface BrowserErrorLogConfig {
  GRAFANA_LOGS_URL?: string;
  GRAFANA_LOGS_USER?: string;
  GRAFANA_LOGS_TOKEN?: string;
}

interface BrowserErrorLogRuntime {
  config: BrowserErrorLogConfig;
  permit?: (key: string) => Promise<boolean>;
}

const MAX_BATCH_BYTES = 8 * 1024;
const DEADLINE_MS = 3000;
const page = z.string().max(128).refine(value => monitoringPage(value) === value);
const script = z.string().max(384).refine(value => monitoringScript(value) === value);
const coordinate = z.int().min(0).max(1_000_000).optional();
const duration = z.string().regex(/^(?:0|[1-9]\d{0,14})$/).optional();
const batch = z.strictObject({ reports: z.array(z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("browser_error"), page,
    kind: z.enum(["script_error", "chunk_load_failed", "unhandled_rejection"]), script: script.optional(),
    line: coordinate, column: coordinate,
  }),
  z.strictObject({ name: z.literal("script_load_attempt_failed"), page, script }),
  z.strictObject({
    name: z.literal("orion_read_failed"), page,
    resource: z.string().max(32).refine(value => readFailureAttributes(`/${value}`, "http_error")?.resource === value),
    outcome: z.enum(["rate_limited", "http_error", "timeout", "network_error", "invalid_payload", "history_boundary"]),
    http_status: z.string().regex(/^[1-5]\d{2}$/).optional(), duration_ms: duration,
    cf_ray: z.string().regex(/^[a-f0-9]{16,32}-[a-z]{3}$/i).optional(),
    relay_failure: z.string().refine(value => readOrionReadFailure(value) !== undefined).optional(),
  }),
  z.strictObject({
    name: z.literal("live_feed"), page, state: z.enum(["stalled", "recovered", "snapshot_fallback"]), duration_ms: duration,
  }),
])).min(1).max(16) });

function lokiDestination(config: BrowserErrorLogConfig) {
  const { GRAFANA_LOGS_URL: target, GRAFANA_LOGS_USER: user, GRAFANA_LOGS_TOKEN: token } = config;
  if (!target || !user || !token || !/^[1-9]\d{0,20}$/.test(user) || !/^[!-~]{1,4096}$/.test(token)) return;
  try {
    const url = new URL(target);
    if (url.protocol === "https:" && /^logs-prod-[a-z0-9-]+\.grafana\.net$/.test(url.hostname) &&
        !url.port && !url.username && !url.password && !url.search && !url.hash && url.pathname === "/loki/api/v1/push") {
      return { url, authorization: `Basic ${btoa(`${user}:${token}`)}` };
    }
  } catch { /* A malformed destination leaves logging disabled. */ }
}

class BatchTooLarge extends Error {}

async function readBatch(request: Request, signal: AbortSignal): Promise<unknown> {
  signal.throwIfAborted();
  if (!request.body) return null;
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > MAX_BATCH_BYTES) throw new BatchTooLarge();
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

const reply = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export function createBrowserErrorLogRelay({ fetcher = fetch, now = Date.now }: { fetcher?: typeof fetch; now?: () => number } = {}) {
  return async (request: Request, { config, permit }: BrowserErrorLogRuntime): Promise<Response> => {
    if (request.method !== "POST") return reply(405);
    const site = request.headers.get("sec-fetch-site");
    const peer = request.headers.get("cf-connecting-ip");
    if (new URL(request.url).origin !== ANALYTICS_ORIGIN || request.headers.get("origin") !== ANALYTICS_ORIGIN ||
        (site !== null && site !== "same-origin") || !peer || !isIP(peer)) return reply(403);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return reply(415);
    const size = request.headers.get("content-length");
    if (size !== null && !/^\d+$/.test(size)) return reply(400);
    if (size !== null && Number(size) > MAX_BATCH_BYTES) return reply(413);

    const destination = lokiDestination(config);
    if (!destination || !permit) return reply(503);
    try {
      if (!await permit(peer)) return reply(429);
    } catch { return reply(503); }

    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
    let input: unknown;
    try { input = await readBatch(request, signal); }
    catch (error) { return reply(error instanceof BatchTooLarge ? 413 : signal.aborted ? 408 : 400); }
    const parsed = batch.safeParse(input);
    if (!parsed.success) return reply(400);

    const timestamp = `${now()}000000`;
    const body = JSON.stringify({ streams: [{
      stream: { app: "stellarchain-explorer", environment: "production", source: "browser" },
      values: parsed.data.reports.map(report => [timestamp, JSON.stringify(report)]),
    }] });
    try {
      const response = await fetchWithoutRedirects(fetcher, destination.url, {
        method: "POST", body, signal, cache: "no-store",
        headers: { authorization: destination.authorization, "content-type": "application/json" },
      });
      void response.body?.cancel().catch(() => {});
      return reply(response.status === 204 ? 204 : 502);
    } catch { return reply(502); }
  };
}
