import { isIP } from "node:net";
import { z } from "zod";
import {
  errorTypes, frameworkErrorDigest, liveFeedStates, maxVitalValue, monitoringScript, monitoringStylesheet, poorVitalThresholds,
  queryImpactStates, readFailureAttributes, workflowStages, type WebVital, type Workflow,
} from "./browser-monitoring-policy";
import { monitoringPage, slowQueryDurationMs } from "./browser-monitoring-location";
import { readOrionReadFailure } from "./orion-read-failure";
import { fetchWithoutRedirects } from "./provider-fetch";
import { ANALYTICS_ORIGIN } from "./site-analytics-policy";

interface BrowserErrorLogConfig {
  GRAFANA_LOGS_URL?: string;
  GRAFANA_LOGS_USER?: string;
  GRAFANA_LOGS_TOKEN?: string;
}

interface BrowserErrorLogRuntime {
  config: BrowserErrorLogConfig;
  permit?: (key: string) => Promise<boolean>;
  workerVersion?: string;
  onDeliveryFailure?: (failure: DeliveryFailure) => void;
}

type DeliveryFailure = { reason: "configuration" | "rate_limiter" | "upstream_timeout" | "upstream_network" }
  | { reason: "upstream_http"; http_status: number };

const MAX_BATCH_BYTES = 8 * 1024;
const DEADLINE_MS = 3000;
const page = z.string().max(128).refine(value => monitoringPage(value) === value);
const script = z.string().max(384).refine(value => monitoringScript(value) === value);
const coordinate = z.int().min(0).max(1_000_000).optional();
const duration = z.string().regex(/^(?:0|[1-9]\d{0,14})$/).optional();
const resource = z.string().max(32).refine(value => readFailureAttributes(`/${value}`, "http_error")?.resource === value);
const httpStatus = z.string().regex(/^[1-5]\d{2}$/).optional();
const ray = z.string().regex(/^[a-f0-9]{16,32}-[a-z]{3}$/i).optional();
const relayFailure = z.string().refine(value => readOrionReadFailure(value) !== undefined).optional();
const batch = z.strictObject({ reports: z.array(z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("browser_error"), page,
    kind: z.enum(["script_error", "chunk_load_failed", "unhandled_rejection"]), script: script.optional(),
    line: coordinate, column: coordinate,
    error_type: z.enum(errorTypes).optional(), react_code: z.int().min(1).max(999).optional(),
    digest: z.string().regex(frameworkErrorDigest).optional(),
  }),
  z.strictObject({ name: z.literal("script_load_attempt_failed"), page, script }),
  z.strictObject({
    name: z.literal("stylesheet_load_failed"), page,
    stylesheet: z.string().max(384).refine(value => monitoringStylesheet(value) === value),
  }),
  z.strictObject({
    name: z.literal("orion_read_failed"), page, resource,
    outcome: z.enum(["rate_limited", "http_error", "timeout", "network_error", "invalid_payload", "history_boundary"]),
    http_status: httpStatus, duration_ms: duration, cf_ray: ray, relay_failure: relayFailure,
  }),
  z.strictObject({
    name: z.literal("query_impact"), page, resource, state: z.enum(queryImpactStates),
    duration_ms: duration, http_status: httpStatus, cf_ray: ray, relay_failure: relayFailure,
  }).refine(report => report.state !== "slow" || Number(report.duration_ms) >= slowQueryDurationMs),
  z.strictObject({
    name: z.literal("poor_web_vital"), page,
    metric: z.custom<WebVital>(value => typeof value === "string" && Object.hasOwn(poorVitalThresholds, value)),
    value: z.int().max(maxVitalValue),
  }).refine(report => report.value > poorVitalThresholds[report.metric]),
  z.strictObject({
    name: z.literal("workflow_failed"), page,
    workflow: z.custom<Workflow>(value => typeof value === "string" && Object.hasOwn(workflowStages, value)),
    stage: z.string().max(16), duration_ms: duration,
  }).refine(report => workflowStages[report.workflow].some(stage => stage === report.stage)),
  z.strictObject({
    name: z.literal("live_feed"), page, state: z.enum(liveFeedStates), duration_ms: duration,
  }),
])).min(1).max(16), release: z.string().regex(/^[a-f0-9]{7,40}$/).optional() });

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
  const nextNotice = new Map<DeliveryFailure["reason"], number>();
  return async (request: Request, { config, permit, workerVersion, onDeliveryFailure }: BrowserErrorLogRuntime): Promise<Response> => {
    if (request.method !== "POST") return reply(405);
    const site = request.headers.get("sec-fetch-site");
    const peer = request.headers.get("cf-connecting-ip");
    if (new URL(request.url).origin !== ANALYTICS_ORIGIN || request.headers.get("origin") !== ANALYTICS_ORIGIN ||
        (site !== null && site !== "same-origin") || !peer || !isIP(peer)) return reply(403);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") return reply(415);
    const size = request.headers.get("content-length");
    if (size !== null && !/^\d+$/.test(size)) return reply(400);
    if (size !== null && Number(size) > MAX_BATCH_BYTES) return reply(413);

    const notice = (failure: DeliveryFailure) => {
      if (!onDeliveryFailure) return;
      const timestamp = now();
      if (timestamp < (nextNotice.get(failure.reason) ?? 0)) return;
      nextNotice.set(failure.reason, timestamp + 60_000);
      try { onDeliveryFailure(failure); }
      catch { /* Diagnostics cannot change the response. */ }
    };
    const destination = lokiDestination(config);
    if (!destination || !permit) {
      notice({ reason: "configuration" });
      return reply(503);
    }
    try {
      if (!await permit(peer)) return reply(429);
    } catch {
      notice({ reason: "rate_limiter" });
      return reply(503);
    }

    const deadline = AbortSignal.timeout(DEADLINE_MS);
    const signal = AbortSignal.any([request.signal, deadline]);
    let input: unknown;
    try { input = await readBatch(request, signal); }
    catch (error) { return reply(error instanceof BatchTooLarge ? 413 : signal.aborted ? 408 : 400); }
    const parsed = batch.safeParse(input);
    if (!parsed.success) return reply(400);

    const timestamp = `${now()}000000`;
    const release = parsed.data.release;
    const metadata = {
      ...(release && { release }),
      ...(workerVersion && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(workerVersion) && { worker_version: workerVersion }),
    };
    const body = JSON.stringify({ streams: [{
      stream: { app: "stellarchain-explorer", environment: "production", source: "browser" },
      values: parsed.data.reports.map(report => [timestamp, JSON.stringify({ ...report, ...metadata })]),
    }] });
    try {
      const response = await fetchWithoutRedirects(fetcher, destination.url, {
        method: "POST", body, signal, cache: "no-store",
        headers: { authorization: destination.authorization, "content-type": "application/json" },
      });
      void response.body?.cancel().catch(() => {});
      if (response.status === 204) return reply(204);
      notice({ reason: "upstream_http", http_status: response.status });
    } catch {
      if (!request.signal.aborted) notice({ reason: deadline.aborted ? "upstream_timeout" : "upstream_network" });
    }
    return reply(502);
  };
}
