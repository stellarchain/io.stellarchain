import { federationQuery, federationQueryString, readFederationEvidence, type FederationNetwork } from "./federation";
import { retryDelay } from "./request-control";
import { fetchWithoutRedirects } from "./provider-fetch";

const MAX_RESPONSE_BYTES = 8192;
const MAX_CONCURRENT_READS = 8;
const DEADLINE_MS = 12_000;
const responseHeaders = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const problem = (status: number, detail: string, headers?: Record<string, string>) =>
  Response.json({ detail }, { status, headers: { ...responseHeaders, ...headers } });

async function boundedEvidence(response: Response, signal: AbortSignal): Promise<unknown> {
  const body = response.body;
  if (!body) return null;
  if (!/^application\/(?:hal\+)?json(?:;|$)/i.test(response.headers.get("content-type") ?? "") ||
    Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES) {
    void body.cancel().catch(() => {});
    return null;
  }
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) break;
      text += decoder.decode(value, { stream: true });
    }
    cancel();
    return null;
  } catch {
    cancel();
    return null;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

/** The site makes only bounded SEP-2 name and account queries to its configured Orion deployment. */
export function createFederationRelay(
  deployment: { origin: string; network: FederationNetwork },
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
) {
  const endpoint = new URL("/federation", deployment.origin);
  let pending = 0;
  let cooldownUntil = 0;
  const limited = (seconds: number) => problem(429, "Federation lookups are busy. Please try again.", { "retry-after": String(seconds) });
  const unavailable = () => problem(503, "Federation lookup is temporarily unavailable. Please try again.");
  return async function resolve(request: Request, epochSignal?: AbortSignal): Promise<Response> {
    if (request.method !== "GET") return problem(405, "Federation lookups use GET.", { allow: "GET" });
    const search = new URL(request.url).search;
    if (search.length > 1024 || request.headers.get("accept")?.includes("text/event-stream"))
      return problem(400, "Use a bounded federation name or Stellar account.");
    const params = new URLSearchParams(search);
    const query = params.size === 2 && params.has("type") && params.has("q")
      ? federationQuery(params.get("type")!, params.get("q")!) : null;
    if (!query) return problem(400, "Use a federation name or an exact Stellar G… account.");
    const remaining = cooldownUntil - now();
    if (remaining > 0) return limited(Math.ceil(remaining / 1000));
    if (pending >= MAX_CONCURRENT_READS) return limited(1);

    pending++;
    const signals = [request.signal, AbortSignal.timeout(DEADLINE_MS)];
    if (epochSignal) signals.push(epochSignal);
    const signal = AbortSignal.any(signals);
    try {
      const url = new URL(endpoint);
      url.search = federationQueryString(query);
      const upstream = await fetchWithoutRedirects(fetcher, url, {
        method: "GET", signal, cache: "no-store", referrerPolicy: "no-referrer",
        headers: { accept: "application/hal+json, application/json", "cache-control": "no-cache, no-store" },
      });
      if (upstream.status === 429) {
        void upstream.body?.cancel().catch(() => {});
        const receivedAt = now();
        cooldownUntil = Math.max(cooldownUntil, receivedAt + retryDelay(0, 429, upstream.headers.get("retry-after") ?? undefined, receivedAt));
        return limited(Math.ceil((cooldownUntil - receivedAt) / 1000));
      }
      const value = await boundedEvidence(upstream, signal);
      if (signal.aborted) return unavailable();
      const evidence = readFederationEvidence(value, query, deployment.network, upstream.status);
      if (evidence) return Response.json(evidence, { status: upstream.status, headers: responseHeaders });
      return upstream.status === 503 || upstream.status === 504
        ? unavailable() : problem(502, "Orion did not supply valid evidence for the federation lookup.");
    } catch {
      return unavailable();
    } finally {
      pending--;
    }
  };
}
