import { isIP } from "node:net";
import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { browserObservationBatch, readBrowserObservationFields } from "./browser-observation";
import { fetchWithoutRedirects } from "./provider-fetch";

interface BrowserErrorLogConfig {
  GRAFANA_LOGS_URL?: string;
  GRAFANA_LOGS_USER?: string;
  GRAFANA_LOGS_TOKEN?: string;
}

interface BrowserErrorLogRuntime {
  config: BrowserErrorLogConfig;
  permit?: (key: string) => Promise<boolean>;
  workerVersion?: string;
  onObservation?: (observation: BrowserObservation) => void;
  onDeliveryFailure?: (failure: DeliveryFailure) => void;
}

type BrowserObservation = {
  service: "browser-telemetry";
  event: string;
  route: string;
  [attribute: string]: string | number | boolean | undefined;
};

type DeliveryFailure = { reason: "configuration" | "rate_limiter" | "upstream_timeout" | "upstream_network" }
  | { reason: "upstream_http"; http_status: number };

const MAX_BATCH_BYTES = 8 * 1024;
const DEADLINE_MS = 3000;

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
  return async (request: Request, { config, permit, workerVersion, onObservation, onDeliveryFailure }: BrowserErrorLogRuntime): Promise<Response> => {
    if (request.method !== "POST") return reply(405);
    const site = request.headers.get("sec-fetch-site");
    const peer = request.headers.get("cf-connecting-ip");
    if (new URL(request.url).origin !== MONITORING_ORIGIN || request.headers.get("origin") !== MONITORING_ORIGIN ||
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
    const badDestination = !destination && Object.values(config).some(value => value !== undefined);
    if ((!destination && !onObservation) || !permit) {
      notice({ reason: "configuration" });
      return reply(503);
    }
    if (badDestination) notice({ reason: "configuration" });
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
    const parsed = browserObservationBatch.safeParse(input);
    if (!parsed.success) return reply(400);

    const timestamp = `${now()}000000`;
    const release = parsed.data.release;
    const metadata = {
      ...(release && { release }),
      ...(workerVersion && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(workerVersion) && { worker_version: workerVersion }),
    };
    const privacyOptOut = request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1";
    if (onObservation) {
      for (const report of parsed.data.reports) {
        if (privacyOptOut && report.name === "web_vital_sample") continue;
        const fields = readBrowserObservationFields(report.name, report);
        if (!fields) continue;
        if (privacyOptOut && "sampled" in fields) delete fields.sampled;
        try {
          onObservation({
            service: "browser-telemetry", event: report.name, route: report.page.slice(MONITORING_ORIGIN.length), ...fields, ...metadata,
          });
        } catch { /* Worker observation cannot interrupt the existing delivery. */ }
      }
    }
    if (!destination) return reply(badDestination ? 503 : 204);
    const reports = parsed.data.reports.filter(report => report.name !== "web_vital_sample");
    if (!reports.length) return reply(204);
    const body = JSON.stringify({ streams: [{
      stream: { app: "stellarchain-explorer", environment: "production", source: "browser" },
      values: reports.map(report => [timestamp, JSON.stringify({ ...report, sampled: undefined, ...metadata })]),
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
