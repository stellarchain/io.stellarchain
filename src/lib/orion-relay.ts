import type { Lease, LeaseStore } from "./shared-lease-store";
import { ORION_EPOCH_HEADER, ORION_EPOCH_QUERY } from "./network-epoch";
import { orionEpochConflict, orionEpochUnavailable, readOrionEpoch, type OrionEpochReader } from "./network-epoch-relay";
import { leaseMs, orionEndpoint, orionReadLabels, UNSUPPORTED_PATH, type Admission } from "./orion-endpoints";
import { createSingleFlight, isTransientGatewayStatus, ORION_READ_STARTED_AT_HEADER, ORION_UPSTREAM_JSON_TIMEOUT_MS, ORION_UPSTREAM_SSE_HANDSHAKE_TIMEOUT_MS, retryDelay } from "./request-control";
import { ORION_READ_FAILURE_HEADER, readOrionReadFailure, type OrionReadFailure } from "./orion-read-failure";
import { isBeforeHistoryProblem, ORION_NODE_HEADER, readOrionNode } from "./orion-history-problem";
import { createOrionLedgerWitness, ledgerWitnessScope } from "./orion-ledger-witness";
import { EXPLORER_NETWORK, IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { operationParentReadMode } from "./transaction-detail-read";
import { fetchWithoutRedirects } from "./provider-fetch";

type Entry = Lease;
type ReadMode = "json" | "sse";
type JsonAdmission = (value: unknown) => Admission;
type FailureReason = OrionReadFailure | "history_boundary" | "epoch_unavailable" | "ledger_conflict" | "ledger_unverified";
type ReadOutcome = "failed" | "recovered";
interface ReadContext {
  resource: string;
  operation: string;
  mode: ReadMode;
  cf_ray?: string;
}
interface ReadObservation {
  startedAt: number;
  latestStatus?: number;
  retryStatus?: number;
  reason?: FailureReason;
}
interface ReadNotice extends ReadContext {
  event: "orion_relay_read";
  network: typeof EXPLORER_NETWORK.id;
  outcome: ReadOutcome;
  reason: FailureReason;
  latestStatus?: number;
  http_status: number;
  retry_status?: number;
  duration_ms: number;
  occurrences: number;
}
const FAILURE_NOTICE_INTERVAL_MS = 60_000;
const unavailable = "Orion is temporarily unavailable. Please try again.";
const noSniff = { "x-content-type-options": "nosniff" };
const mediaType = (response: Response) => response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
const discardBody = (body: Response["body"]) => { void body?.cancel().catch(() => {}); };

class OrionTransportError extends Error {
  readonly failure: "timeout" | "transport";

  constructor(signal?: AbortSignal | null) {
    super(unavailable);
    this.failure = signal?.reason?.name === "TimeoutError" ? "timeout" : "transport";
  }
}

// Allow large XDR and candle pages while bounding the decoded JSON buffer.
const MAX_JSON_BYTES = 16 * 1024 * 1024;

const abortReason = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException("Aborted", "AbortError");

async function readJsonText(body: Response["body"], signal?: AbortSignal): Promise<string | null> {
  if (!body) return "";
  if (signal?.aborted) {
    void body.cancel().catch(() => {});
    throw abortReason(signal);
  }
  const reader = body.getReader();
  let rejectAbort: (reason: unknown) => void = () => {};
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  // Handled up front: rejections only surface through Promise.race below.
  void aborted.catch(() => {});
  const onAbort = () => {
    void reader.cancel().catch(() => {});
    rejectAbort(signal ? abortReason(signal) : new DOMException("Aborted", "AbortError"));
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";

  try {
    while (true) {
      if (signal?.aborted) throw abortReason(signal);
      const { done, value } = await Promise.race([reader.read(), aborted]);
      // reader.cancel() settles a pending read as done: never accept partial bytes after an abort.
      if (signal?.aborted) throw abortReason(signal);
      bytes += value?.byteLength ?? 0;
      if (bytes > MAX_JSON_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      try {
        text += decoder.decode(value, { stream: !done });
      } catch {
        void reader.cancel().catch(() => {});
        return null;
      }
      if (done) return text;
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    try { reader.releaseLock(); } catch { /* A cancelled reader with an in-flight pull releases after settling. */ }
  }
}

function admitJson(body: string, admit?: JsonAdmission): Admission {
  try {
    const parsed: unknown = JSON.parse(body);
    return admit?.(parsed) ?? "cache";
  } catch {
    return "reject";
  }
}

// Public reads only. What is admitted, leased and kept of each endpoint is described in `orion-endpoints.ts`.
// JSON is cached briefly; a live SSE body is never buffered or cached.
export function createOrionRelay(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
  onNotice?: (notice: ReadNotice) => void,
  readEpoch: OrionEpochReader | null = readOrionEpoch,
  shared: LeaseStore | null = null,
  timeouts: { jsonMs?: number; sseHandshakeMs?: number } = {},
) {
  const jsonTimeoutMs = timeouts.jsonMs ?? ORION_UPSTREAM_JSON_TIMEOUT_MS;
  const sseHandshakeTimeoutMs = timeouts.sseHandshakeMs ?? ORION_UPSTREAM_SSE_HANDSHAKE_TIMEOUT_MS;
  const cache = new Map<string, Entry>();
  const singleFlight = createSingleFlight();
  let cachedEpochSignal: AbortSignal | undefined;
  let epochGeneration = 0;
  let cachedCharacters = 0;
  let cooldown: Entry | null = null;
  const notices = new Map<string, { next: number; suppressed: number }>();
  const report = (context: ReadContext, observed: ReadObservation, outcome: ReadOutcome, reason: FailureReason, status: number) => {
    if (!onNotice) return;
    const { resource, operation, mode } = context;
    const key = `${resource}:${operation}:${mode}:${outcome}:${reason}`;
    const previous = notices.get(key);
    const time = now();
    if (previous && time < previous.next) {
      previous.suppressed++;
      return;
    }
    notices.set(key, { next: time + FAILURE_NOTICE_INTERVAL_MS, suppressed: 0 });
    try {
      onNotice({
        event: "orion_relay_read", network: EXPLORER_NETWORK.id, ...context, outcome, reason, http_status: status,
        ...(observed.latestStatus !== undefined && { latestStatus: observed.latestStatus }),
        ...(observed.retryStatus !== undefined && { retry_status: observed.retryStatus }),
        duration_ms: Math.max(0, time - observed.startedAt), occurrences: (previous?.suppressed ?? 0) + 1,
      });
    } catch {
      // Observability cannot change a relay response.
    }
  };
  const headersFor = (upstream: Response, contentType: string): Record<string, string> => {
    const headers: Record<string, string> = { ...noSniff, "content-type": contentType };
    for (const name of ["retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset", "latest-ledger"]) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    if (upstream.status === 429) headers[ORION_READ_FAILURE_HEADER] = "rate_limit";
    else if (upstream.status >= 500) headers[ORION_READ_FAILURE_HEADER] = "upstream_http";
    return headers;
  };
  const unavailableEntry = (upstream: Response): Entry => ({
    body: JSON.stringify({ detail: unavailable }),
    status: upstream.ok ? 502 : upstream.status,
    headers: {
      ...headersFor(upstream, "application/json"),
      ...(upstream.ok && { [ORION_READ_FAILURE_HEADER]: "invalid_payload" }),
    },
    expires: 0,
  });
  const fetchUpstream = async (url: string, options: RequestInit) => {
    let upstream: Response;
    try {
      upstream = await fetchWithoutRedirects(fetcher, url, options);
    } catch {
      throw new OrionTransportError(options.signal);
    }
    if (upstream.status === 429) {
      const receivedAt = now();
      const entry = unavailableEntry(upstream);
      entry.expires = receivedAt + retryDelay(0, 429, entry.headers["retry-after"], receivedAt);
      // The cooldown starts at receipt of the headers, independent of the diagnostic body.
      if (!cooldown || entry.expires > cooldown.expires) cooldown = entry;
    }
    return upstream;
  };
  const verifyLedgerWitness = createOrionLedgerWitness(async (url, options) => {
    const response = await fetchUpstream(url, options);
    if (!response.ok || !/^application\/(?:[\w.+-]+\+)?json$/.test(mediaType(response))) {
      discardBody(response.body);
      return null;
    }
    const body = await readJsonText(response.body);
    return body === null ? null : JSON.parse(body);
  }, now);
  const remember = (key: string, entry: Entry) => {
    cachedCharacters -= cache.get(key)?.body.length ?? 0;
    cache.delete(key); cache.set(key, entry); cachedCharacters += entry.body.length;
    while (cache.size > 200 || cachedCharacters > 4000000) {
      const oldest = cache.keys().next().value;
      if (!oldest) break;
      cachedCharacters -= cache.get(oldest)!.body.length;
      cache.delete(oldest);
    }
  };
  const respond = (entry: Entry, epoch?: string) => {
    // A leased entry is what every reader receives until it expires, so a browser may keep it
    // for what remains of that lease. Sandbox reads depend on the epoch the request named and stay unstored.
    const lease = entry.status === 200 && !epoch ? Math.floor((entry.expires - now()) / 1000) : 0;
    const headers: Record<string, string> = { ...entry.headers, "cache-control": lease >= 1 ? `public, max-age=${lease}` : "no-store" };
    if (epoch) headers[ORION_EPOCH_HEADER] = epoch;
    if (entry.status === 429 && cooldown) {
      headers["retry-after"] = String(Math.max(0, Math.ceil((cooldown.expires - now()) / 1000)));
    }
    return new Response(entry.body, { status: entry.status, headers });
  };
  const readJson = async (upstream: Response, startedAt: number, ttl: number, signal: AbortSignal, admit?: JsonAdmission): Promise<Entry> => {
    const type = mediaType(upstream);
    if (/^application\/(?:[\w.+-]+\+)?json$/.test(type)) {
      let body: string | null;
      try {
        body = await readJsonText(upstream.body, signal);
      } catch {
        if (!upstream.ok) return unavailableEntry(upstream);
        throw new OrionTransportError(signal);
      }
      // Keep the original text so validation cannot round serialized integers.
      if (body !== null) {
        const admission = admitJson(body, upstream.ok ? admit : undefined);
        if (admission !== "reject") {
          const expires = admission === "cache" ? now() + ttl : 0;
          // Orion labels its JSON `application/hal+json`, which the edge leaves uncompressed.
          // A problem document keeps its own type.
          const headers = headersFor(upstream, upstream.ok ? "application/json" : type);
          if (upstream.ok) headers[ORION_READ_STARTED_AT_HEADER] = String(startedAt);
          return { body, status: upstream.status, headers, expires };
        }
      }
    } else {
      discardBody(upstream.body);
    }
    return unavailableEntry(upstream);
  };
  return async function relay(request: Request, path: string[]): Promise<Response> {
    if (request.method !== "GET" && request.method !== "HEAD") return Response.json({ detail: "Read-only endpoint" }, { status: 405 });
    const endpoint = orionEndpoint(path);
    if (!endpoint) return Response.json({ detail: UNSUPPORTED_PATH }, { status: 400 });
    const url = new URL(`${ORION_ORIGIN}/${path.map(encodeURIComponent).join("/")}`);
    url.search = new URL(request.url).search;
    if (url.search.length > 4096) return Response.json({ detail: "Query too long" }, { status: 400 });
    const epochs = url.searchParams.getAll(ORION_EPOCH_QUERY);
    if (epochs.length > 1) return orionEpochConflict();
    const headerEpoch = request.headers.get(ORION_EPOCH_HEADER);
    if (headerEpoch !== null && epochs.length && headerEpoch !== epochs[0]) return orionEpochConflict();
    const expectedEpoch = headerEpoch ?? epochs[0];
    url.searchParams.delete(ORION_EPOCH_QUERY);
    const streaming = request.headers.get("accept")?.includes("text/event-stream") ?? false;
    const parentRead = operationParentReadMode(url);
    const operationParent = parentRead === "operation-parent";
    if (parentRead === "invalid" || (operationParent && streaming)) return Response.json({ detail: "Unsupported Orion operation-parent query" }, { status: 400 });
    url.searchParams.sort();
    const read = { url, path, streaming, operationParent };
    // An endpoint that refuses requests decides before anything is read. The others decide once Orion has answered.
    const guard = endpoint.guarded ? await endpoint.plan?.(read) : undefined;
    if (guard?.refuse) return Response.json({ detail: guard.refuse }, { status: 400 });
    const ray = request.headers.get("cf-ray");
    const context: ReadContext = {
      ...orionReadLabels(path, endpoint),
      mode: streaming ? "sse" : "json",
      ...(ray && /^[a-f0-9]{16,32}-[a-z]{3}$/i.test(ray) && { cf_ray: ray }),
    };
    const epochStartedAt = readEpoch ? now() : 0;
    const epoch = readEpoch ? await readEpoch() : null;
    if (readEpoch && !epoch) {
      const response = orionEpochUnavailable();
      report(context, { startedAt: epochStartedAt }, "failed", "epoch_unavailable", response.status);
      return response;
    }
    if (epoch && streaming && expectedEpoch === undefined) {
      return orionEpochConflict("A verified retained history identity is required for sandbox live streams.");
    }
    if (epoch && endpoint.epochBound && expectedEpoch === undefined) return orionEpochConflict();
    if (epoch && (epoch.signal.aborted || (expectedEpoch !== undefined && expectedEpoch !== epoch.token))) return orionEpochConflict();
    if (epoch && cachedEpochSignal !== epoch.signal) {
      cache.clear();
      cachedCharacters = 0;
      cachedEpochSignal = epoch.signal;
      epochGeneration++;
    }
    const ledgerWitness = epoch && !streaming ? ledgerWitnessScope(path, url) : null;
    // Only the flight owner observes the upstream attempt. Cache hits and
    // callers waiting on an existing flight do not duplicate its notice.
    let observed: ReadObservation | undefined;
    const observe = (entry: Entry) => {
      if (!observed) return;
      const failure = observed.reason ?? readOrionReadFailure(entry.headers[ORION_READ_FAILURE_HEADER]);
      if (failure) report(context, observed, "failed", failure, entry.status);
      else if (observed.retryStatus !== undefined && entry.status >= 200 && entry.status < 300) {
        report(context, observed, "recovered", "upstream_http", entry.status);
      }
    };
    try {
      if (streaming) {
        if (cooldown && cooldown.expires > now()) return respond(cooldown, epoch?.token);
        const streamHeaders: Record<string, string> = { accept: "text/event-stream" };
        const lastEventId = request.headers.get("last-event-id");
        if (lastEventId) streamHeaders["last-event-id"] = lastEventId;
        const handshake = new AbortController();
        const handshakeTimer = setTimeout(() => handshake.abort(new DOMException("SSE handshake timeout", "TimeoutError")), sseHandshakeTimeoutMs);
        const signal = epoch
          ? AbortSignal.any([epoch.signal, request.signal, handshake.signal])
          : AbortSignal.any([request.signal, handshake.signal]);
        observed = { startedAt: now() };
        let upstream: Response;
        try {
          upstream = await fetchUpstream(url.toString(), { headers: streamHeaders, signal, cache: "no-store" });
        } finally {
          clearTimeout(handshakeTimer);
        }
        observed.latestStatus = upstream.status;
        if (epoch?.signal.aborted) {
          discardBody(upstream.body);
          return orionEpochConflict();
        }
        if (!upstream.ok) {
          // EventSource uses the handshake status; a diagnostic body can stall indefinitely.
          discardBody(upstream.body);
          request.signal.throwIfAborted();
          const entry = unavailableEntry(upstream);
          observe(entry);
          return respond(entry, epoch?.token);
        }
        if (mediaType(upstream) !== "text/event-stream") {
          discardBody(upstream.body);
          const entry = unavailableEntry(upstream);
          observe(entry);
          return respond(entry, epoch?.token);
        }
        const headers: Record<string, string> = { ...headersFor(upstream, "text/event-stream"), "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" };
        if (epoch) headers[ORION_EPOCH_HEADER] = epoch.token;
        return new Response(upstream.body, { status: upstream.status, headers });
      }
      const requestUrl = url.toString();
      // Only the relay uses the parent marker to distinguish flights.
      const upstreamUrl = operationParent ? url.origin + url.pathname : requestUrl;
      const cacheKey = epoch ? `${epoch.token}\n${epochGeneration}\n${requestUrl}` : requestUrl;
      const cached = cache.get(cacheKey);
      if (cached && cached.expires > now()) return respond(cached, epoch?.token);
      // A cooldown protects new upstream work. Fresh admitted bytes already cost no upstream request.
      if (cooldown && cooldown.expires > now()) return respond(cooldown, epoch?.token);
      // Another isolate may hold the lease. Sandbox reads are bound to an epoch this store does not know.
      const selfOrigin = new URL(request.url).origin;
      if (shared && !epoch) {
        const lease = await shared.get(selfOrigin, cacheKey, now()).catch(() => null);
        if (lease) {
          remember(cacheKey, lease);
          return respond(lease);
        }
      }
      const entry = await singleFlight(cacheKey, async () => {
        const startedAt = now();
        const attempt: ReadObservation = { startedAt };
        observed = attempt;
        const timeout = AbortSignal.timeout(jsonTimeoutMs);
        const signal = epoch ? AbortSignal.any([epoch.signal, timeout]) : timeout;
        const fetchJson = async () => {
            attempt.latestStatus = undefined;
            const response = await fetchUpstream(upstreamUrl, { headers: { accept: "application/json" }, signal, cache: "no-store" });
            attempt.latestStatus = response.status;
            return response;
          };
          let upstream = await fetchJson();
          const plan = endpoint.guarded ? guard : await endpoint.plan?.(read);
          const cursorRead = url.searchParams.has("cursor");
          const liveHead = url.searchParams.get("order") === "desc" && !cursorRead;
          if (IS_MAINNET && !epoch && endpoint.retriesHead && liveHead && plan && isTransientGatewayStatus(upstream.status)) {
            // Share one brief retry and leave most of the original deadline available for its body.
            const wait = retryDelay(0, upstream.status, upstream.headers.get("retry-after") ?? undefined, now());
            const delay = wait + Math.floor(Math.random() * 250);
            if (!signal.aborted && delay <= 2_500 && now() - startedAt + delay <= jsonTimeoutMs - 5_000) {
              discardBody(upstream.body);
              await new Promise<void>(resolve => setTimeout(resolve, delay));
              if (cooldown && cooldown.expires > now()) {
                observed = undefined;
                return cooldown;
              }
              if (signal.aborted) return unavailableEntry(upstream);
              attempt.retryStatus = upstream.status;
              upstream = await fetchJson();
            }
          }
          const admit = plan?.admit;
          const result = await readJson(upstream, startedAt, leaseMs(endpoint, url), signal, admit && (value => admit(value, startedAt)));
          // Every reader of a reduced page receives the rows it shows, not the megabytes they arrive in.
          const reduced = plan?.reduced?.();
          if (reduced !== undefined && result.status === 200) result.body = reduced;
          if (plan?.historyNode !== undefined && cursorRead && result.status === 410 && isBeforeHistoryProblem(JSON.parse(result.body))) {
            attempt.reason = "history_boundary";
            const node = readOrionNode(upstream.headers.get(ORION_NODE_HEADER));
            if (node && plan.historyNode) result.headers[ORION_NODE_HEADER] = node;
          }
          if (ledgerWitness && epoch && result.status >= 200 && result.status < 300) {
            const verdict = await verifyLedgerWitness(ledgerWitness, JSON.parse(result.body), epoch.signal, signal);
            if (verdict !== "verified") {
              attempt.reason = verdict === "conflict" ? "ledger_conflict" : "ledger_unverified";
              return {
                body: JSON.stringify(verdict === "conflict"
                  ? { code: "orion_ledger_conflict", detail: "Orion ledger sources disagree for this network. The record was withheld." }
                  : { code: "orion_ledger_unverified", detail: "Orion could not corroborate this ledger in the selected network's retained RPC history." }),
                headers: { ...noSniff, "content-type": "application/json" },
                status: verdict === "conflict" ? 409 : 503,
                expires: 0,
              };
            }
          }
          if (!epoch?.signal.aborted && upstream.ok && result.expires > now() && result.body.length < (endpoint.leaseUpTo ?? 1_000_000)) {
            remember(cacheKey, result);
            // The store is an optimisation: its failure never fails the read.
            if (shared && !epoch) await shared.put(selfOrigin, cacheKey, result, now()).catch(() => {});
          }
        return result;
      });
      if (epoch?.signal.aborted) return orionEpochConflict();
      observe(entry);
      return respond(entry, epoch?.token);
    } catch (error) {
      if (epoch?.signal.aborted) return orionEpochConflict();
      const failure = error instanceof OrionTransportError ? error.failure : "relay_error";
      if (observed && (!streaming || !request.signal.aborted)) report(context, observed, "failed", failure, 502);
      if (request.signal.aborted) return Response.json({ detail: "Request canceled" }, { status: 499, headers: noSniff });
      return Response.json({ detail: unavailable }, {
        status: 502, headers: { ...noSniff, "cache-control": "no-store", [ORION_READ_FAILURE_HEADER]: failure },
      });
    }
  };
}
