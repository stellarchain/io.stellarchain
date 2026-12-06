import { accountDetailOwner, hasAccountIdentity, isAccountDetailRecord } from "./account-detail-read";
import { hasClaimableBalanceIdentity, isClaimableDetailRecord, isClaimableOpenObservation } from "./claimable-detail-read";
import { ORION_EPOCH_HEADER, ORION_EPOCH_QUERY } from "./network-epoch";
import { orionEpochConflict, orionEpochUnavailable, readOrionEpoch, type OrionEpochReader } from "./network-epoch-relay";
import { createSingleFlight, isTransientGatewayStatus, ORION_LIVE_HEAD_CACHE_MS, ORION_READ_STARTED_AT_HEADER, ORION_UPSTREAM_JSON_TIMEOUT_MS, retryDelay } from "./request-control";
import { ORION_READ_FAILURE_HEADER, readOrionReadFailure, type OrionReadFailure } from "./orion-read-failure";
import { isBeforeHistoryProblem, ORION_NODE_HEADER, readOrionNode } from "./orion-history-problem";
import { createOrionLedgerWitness, ledgerWitnessScope } from "./orion-ledger-witness";
import { EXPLORER_NETWORK, IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { isTransactionDetailRecord, operationParentReadMode } from "./transaction-detail-read";
import { isTransactionHash } from "./transaction-identity";
import { isTransactionOperationsRequest } from "./transaction-operation-read";
import { isLedgerCloseRecord, isLedgerDetailRecord, ledgerTotalCoins } from "./ledger-detail-read";
import { parseLedgerSequence } from "./ledger-sequence";
import { liveSnapshotCollection, parseLiveSnapshotRecords } from "./live-snapshot-read";
import { isOperationDetailRecord, isOperationParentRecord } from "./operation-detail-read";
import { operationDetailId } from "./operation-toid";
import { isPoolId } from "./stellar-model";
import { UTC_DAY_MS } from "./utc-day";
import { fetchWithoutRedirects } from "./provider-fetch";

interface Entry { body: string; status: number; headers: Record<string, string>; expires: number }
type ReadMode = "json" | "sse";
type Admission = "cache" | "uncached" | "reject";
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
const collections = new Set(["accounts", "transactions", "operations", "ledgers", "assets", "markets", "order_book", "contracts", "statistics", "fee_stats", "liquidity_pools", "claimable_balances", "trades", "trade_aggregations"]);
const relatedReads = new Set(["effects", "flows", "holders", "operations", "payments", "statistics", "trades", "transactions", "transfers"]);
const immutableDetails = new Map<string, (id: string) => JsonAdmission | undefined>([
  ["transactions", id => {
    if (!isTransactionHash(id)) return;
    return value => isTransactionDetailRecord(value, id) ? "cache" : "reject";
  }],
  ["ledgers", id => {
    const sequence = parseLedgerSequence(id);
    if (sequence === null) return;
    return value => {
      if (isLedgerDetailRecord(value, sequence) && ledgerTotalCoins(value, sequence) !== null) return "cache";
      // A verified close can still serve the time tool and available ledger detail.
      return isLedgerCloseRecord(value, sequence) ? "uncached" : "reject";
    };
  }],
  ["operations", id => {
    const operation = operationDetailId(id);
    if (operation === null) return;
    return value => {
      if (isOperationDetailRecord(value, operation)) return "cache";
      return isOperationParentRecord(value, operation) ? "uncached" : "reject";
    };
  }],
]);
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

async function readJsonText(body: Response["body"]): Promise<string | null> {
  if (!body) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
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
    reader.releaseLock();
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

// Return syntactically valid provider bytes to these readers even when their
// domain decoder rejects the evidence. The next retry can read upstream.
function cacheWhenDecoded(decode: (value: unknown) => unknown): JsonAdmission {
  return value => {
    try {
      decode(value);
      return "cache";
    } catch {
      return "uncached";
    }
  };
}

// Scoped readers may own witnesses that are absent from the request.
const deferWindowAdmission: JsonAdmission = () => "uncached";

// Public reads only. Cache JSON briefly; never buffer or cache live SSE bodies.
export function createOrionRelay(
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
  onNotice?: (notice: ReadNotice) => void,
  readEpoch: OrionEpochReader | null = readOrionEpoch,
) {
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
  const respond = (entry: Entry, epoch?: string) => {
    const headers: Record<string, string> = { ...entry.headers, "cache-control": "no-store" };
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
        body = await readJsonText(upstream.body);
      } catch {
        if (!upstream.ok) return unavailableEntry(upstream);
        throw new OrionTransportError(signal);
      }
      // Keep the original text so validation cannot round serialized integers.
      if (body !== null) {
        const admission = admitJson(body, upstream.ok ? admit : undefined);
        if (admission !== "reject") {
          const expires = admission === "cache" ? now() + ttl : 0;
          const headers = headersFor(upstream, type);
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
    const cexRead = path.length === 3 && path[0] === "prices" && path[1] === "cex" && ["latest", "candles"].includes(path[2]);
    const globalRecordsRead = path.length === 1 && (path[0] === "payments" || path[0] === "effects");
    const networkRead = path[0] === "network";
    const watchRead = path.length === 2 && path[0] === "watch" && path[1] === "changes";
    if ((path.length && !collections.has(path[0]) && !cexRead && !globalRecordsRead && !networkRead && !watchRead) || path.length > 5 || path.some(part => !/^[a-zA-Z0-9_-]{1,128}$/.test(part))) return Response.json({ detail: "Unsupported Orion read path" }, { status: 400 });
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
    const marketLiquidity = path.length === 2 && path[0] === "markets" && path[1] === "liquidity" ? await import("./market-liquidity-read") : null;
    const liquidityPair = marketLiquidity?.marketLiquidityRequest(url);
    if (marketLiquidity && (!IS_MAINNET || streaming || !liquidityPair)) {
      return Response.json({ detail: "Unsupported Orion market liquidity read" }, { status: 400 });
    }
    let scopedDecoder: ((value: unknown) => unknown) | undefined;
    if (watchRead) {
      const { readWatchChangeRequest, parseWatchChangePage } = await import("./watch-changes");
      const watch = !streaming && readWatchChangeRequest(url);
      if (!watch) return Response.json({ detail: "Unsupported contract-change query" }, { status: 400 });
      scopedDecoder = value => parseWatchChangePage(value, watch);
    }
    if (networkRead) {
      const { SOROBAN_SETTINGS_PATH, parseSorobanSettings } = await import("./soroban-settings");
      if (!streaming && url.pathname === SOROBAN_SETTINGS_PATH && url.searchParams.size === 0) {
        scopedDecoder = parseSorobanSettings;
      } else if (!streaming) {
        const {
          NETWORK_UPGRADES_PATH, VALIDATOR_QUORUM_PATH, parseNetworkUpgrades,
          parseValidatorParticipation, parseValidatorQuorum, validatorParticipationRequest,
        } = await import("./validator-telemetry");
        const participation = validatorParticipationRequest(url);
        if (participation) scopedDecoder = value => parseValidatorParticipation(value, participation);
        else if (url.pathname === NETWORK_UPGRADES_PATH && url.searchParams.size === 0) scopedDecoder = parseNetworkUpgrades;
        else if (url.pathname === VALIDATOR_QUORUM_PATH && url.searchParams.size === 0) scopedDecoder = parseValidatorQuorum;
      }
      if (!scopedDecoder) return Response.json({ detail: "Unsupported Orion read path" }, { status: 400 });
    }
    if (path.length === 3 && path[0] === "contracts" && path[2] === "flows") {
      const { contractFlowRequest, parseContractFlows } = await import("./contract-flows");
      const flow = !streaming && contractFlowRequest(url);
      if (!flow) return Response.json({ detail: "Unsupported contract flow query" }, { status: 400 });
      scopedDecoder = value => parseContractFlows(value, flow);
    }
    if (globalRecordsRead) {
      const cursorPattern = path[0] === "payments" ? /^\d{1,19}$/ : /^\d{1,19}-\d{1,10}$/;
      const args = url.searchParams, checks = {
        cursor: (value: string) => cursorPattern.test(value),
        limit: (value: string) => /^[1-9]\d{0,2}$/.test(value) && Number(value) <= 200,
        order: (value: string) => value === "asc" || value === "desc",
      };
      if (streaming || [...args].some(([key, value]) => !Object.hasOwn(checks, key) || args.getAll(key).length !== 1 || !checks[key as keyof typeof checks](value))) {
        return Response.json({ detail: "Unsupported Orion history query" }, { status: 400 });
      }
    }
    const ray = request.headers.get("cf-ray");
    const context: ReadContext = {
      resource: cexRead ? "cex" : path[0] ?? "root",
      operation: cexRead ? path[2] : watchRead ? "changes" : marketLiquidity ? "liquidity"
        : path.length <= 1 ? "collection" : path.length === 2 ? "detail" : relatedReads.has(path[2]) ? path[2] : "related",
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
    if (epoch && watchRead && expectedEpoch === undefined) return orionEpochConflict();
    if (epoch && (epoch.signal.aborted || (expectedEpoch !== undefined && expectedEpoch !== epoch.token))) return orionEpochConflict();
    if (epoch && cachedEpochSignal !== epoch.signal) {
      cache.clear();
      cachedCharacters = 0;
      cachedEpochSignal = epoch.signal;
      epochGeneration++;
    }
    url.searchParams.sort();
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
        const signal = epoch ? AbortSignal.any([epoch.signal, request.signal]) : request.signal;
        observed = { startedAt: now() };
        const upstream = await fetchUpstream(url.toString(), { headers: streamHeaders, signal, cache: "no-store" });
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
      const entry = await singleFlight(cacheKey, async () => {
        const startedAt = now();
        const attempt: ReadObservation = { startedAt };
        observed = attempt;
        const timeout = AbortSignal.timeout(ORION_UPSTREAM_JSON_TIMEOUT_MS);
        const signal = epoch ? AbortSignal.any([epoch.signal, timeout]) : timeout;
        const fetchJson = async () => {
          attempt.latestStatus = undefined;
          const response = await fetchUpstream(upstreamUrl, { headers: { accept: "application/json" }, signal, cache: "no-store" });
          attempt.latestStatus = response.status;
          return response;
        };
        let upstream = await fetchJson();
        const immutableDetail = path.length === 2 ? immutableDetails.get(path[0]) : undefined;
        const accountOwner = path.length === 2 && path[0] === "accounts" ? accountDetailOwner(path[1]) : null;
        const cursorRead = url.searchParams.has("cursor");
        const accountOperationsRead = path.length === 3 && path[0] === "accounts" && path[2] === "operations";
        const liveHead = url.searchParams.get("order") === "desc" && !cursorRead;
        const liveSnapshot = liveSnapshotCollection(url);
        const globalHead = liveHead && path.length === 1 && (path[0] === "transactions" || path[0] === "ledgers");
        if (IS_MAINNET && !epoch && globalHead && isTransientGatewayStatus(upstream.status)) {
          const canonicalHead = liveSnapshot || (path[0] === "ledgers"
            ? (await import("./ledger-collection-read")).ledgerCollectionRequest(url)
            : (await import("./transaction-collection-read")).transactionCollectionRequest(url));
          // Share one brief retry and leave most of the original deadline available for its body.
          const wait = retryDelay(0, upstream.status, upstream.headers.get("retry-after") ?? undefined, now());
          const delay = wait + Math.floor(Math.random() * 250);
          if (canonicalHead && !signal.aborted && delay <= 2_500 && now() - startedAt + delay <= ORION_UPSTREAM_JSON_TIMEOUT_MS - 5_000) {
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
        const marketContinuation = cursorRead && path.length === 1 && path[0] === "markets";
        const ttl = immutableDetail ? 300000 : cexRead ? 60000 : path[0] === "statistics" ? 60000 : liveHead || liquidityPair || (path.length <= 1 && ["ledgers", "transactions", "operations"].includes(path[0])) ? ORION_LIVE_HEAD_CACHE_MS : 10000;
        let admission = marketContinuation ? deferWindowAdmission : accountOwner ? (value: unknown): Admission => {
          if (isAccountDetailRecord(value, accountOwner)) return "cache";
          // Watch can use partial facts about a verified account before its full detail is available.
          return hasAccountIdentity(value, accountOwner) ? "uncached" : "reject";
        } : immutableDetail?.(path[1]);
        if (scopedDecoder) {
          const decode = scopedDecoder;
          admission = value => {
            decode(value);
            return watchRead ? "uncached" : "cache";
          };
        } else if (operationParent) {
          // Exact hash admission alone cannot bind a transaction to a
          // separately loaded operation. Leave that contextual read unleased.
          admission = value => isTransactionDetailRecord(value, path[1]) ? "uncached" : "reject";
        }
        if (upstream.ok) {
          // Membership is immutable, but the browser checks the parent count,
          // outcome and fee-bump aliases before admitting a transaction page.
          if (isTransactionOperationsRequest(url)) admission = deferWindowAdmission;
          const params = url.searchParams;
          let parse: ((value: unknown) => unknown) | undefined;
          if (liveSnapshot) {
            admission = value => {
              parseLiveSnapshotRecords(liveSnapshot, value);
              return "cache";
            };
          } else if (cexRead && path[2] === "latest" && params.size === 0) {
            parse = (await import("./cex-prices")).parseCexLatest;
          } else if (path.length === 1 && path[0] === "operations" && params.get("join") === "transactions") {
            const { isTransactionRecordsRequest, parseTransactionRecordPage } = await import("./transaction-records");
            if (isTransactionRecordsRequest(url)) {
              if (cursorRead) admission = deferWindowAdmission;
              else parse = parseTransactionRecordPage;
            }
          } else if (path.length === 1 && path[0] === "operations") {
            const { operationRecordsRequest, parseOperationRecordPage } = await import("./operation-records-read");
            const records = operationRecordsRequest(url);
            if (records?.cursor != null) admission = deferWindowAdmission;
            else if (records) parse = value => parseOperationRecordPage(value, url);
          } else if (path.length === 1 && path[0] === "ledgers" && params.get("limit") === "50") {
            const { ledgerCollectionRequest, parseLedgerCollectionPage } = await import("./ledger-collection-read");
            const ledgers = ledgerCollectionRequest(url);
            if (ledgers?.cursor != null) admission = deferWindowAdmission;
            else if (ledgers) parse = value => parseLedgerCollectionPage(value, url);
          } else if (cexRead && path[2] === "candles") {
            const { cexCandleRequest, parseCexCandlePage } = await import("./cex-prices");
            const candles = cexCandleRequest(url);
            if (candles) parse = value => parseCexCandlePage(value, url, candles.interval, candles.quote);
          } else if (path.length === 1 && path[0] === "assets" && cursorRead && params.get("view") === "established") {
            const { isEstablishedRankingContinuation } = await import("./asset-ranking");
            if (isEstablishedRankingContinuation(url)) admission = deferWindowAdmission;
          } else if (path.length === 1 && path[0] === "assets" && params.size === 3 && params.get("limit") === "1") {
            const code = params.get("asset_code"), issuer = params.get("asset_issuer");
            if (code && issuer) {
              const id = `${code}:${issuer}`;
              const { parseIssuedAssetId, parseIssuedAssetLookup } = await import("./stellar-model");
              if (parseIssuedAssetId(id)) parse = value => parseIssuedAssetLookup(value, id);
            }
          } else if (path.length === 1 && path[0] === "assets" && (params.get("limit") === "30" || params.get("limit") === "50")) {
            const { issuedAssetCollectionRequest, parseIssuedAssetCollectionPage } = await import("./issued-asset-collection-read");
            const assets = issuedAssetCollectionRequest(url);
            if (assets?.cursor != null) admission = deferWindowAdmission;
            else if (assets) parse = value => parseIssuedAssetCollectionPage(value, url);
          } else if (path.length === 1 && path[0] === "order_book") {
            const { marketOrderBookRequest, parseMarketOrderBook } = await import("./market-detail");
            const request = marketOrderBookRequest(url);
            if (request) parse = value => parseMarketOrderBook(value, request.pair, request.limit);
          } else if (path.length === 1 && path[0] === "claimable_balances" && params.get("order") === "desc") {
            const { claimableCollectionRequest, parseClaimableCollectionPage } = await import("./claimable-collection-read");
            const balances = claimableCollectionRequest(url);
            if (balances?.cursor != null) admission = deferWindowAdmission;
            else if (balances?.limit === 200) {
              const { parseClaimableSamplePage } = await import("./claimable-sample");
              parse = value => parseClaimableSamplePage(value, null);
            } else if (balances) parse = value => parseClaimableCollectionPage(value, url);
          } else if (path.length === 3 && path[0] === "accounts" && path[2] === "payments") {
            const { accountPaymentsRequest, parseAccountPaymentsPage } = await import("./account-payment-read");
            const payments = accountPaymentsRequest(url);
            if (payments && (payments.mode === "statement" || payments.cursor !== null)) admission = deferWindowAdmission;
            else if (payments) parse = value => parseAccountPaymentsPage(value, url);
          } else if (accountOperationsRead) {
            const { accountActivityOperationsRequest, isAccountStatementOperationsRequest, parseAccountActivityPage } = await import("./account-activity-read");
            const activity = accountActivityOperationsRequest(url);
            if (activity?.cursor != null || isAccountStatementOperationsRequest(url)) admission = deferWindowAdmission;
            else if (activity) parse = value => parseAccountActivityPage(value, url);
          } else if (path.length === 2 && path[0] === "contracts" && params.size === 0) {
            const { contractSummaryIdentity, contractSummaryPath, hasContractSummaryShape } = await import("./contract-summary-read");
            const id = path[1];
            if (contractSummaryPath(id)) admission = value => {
              const identity = contractSummaryIdentity(value, id);
              if (!identity) return "reject";
              // Saved records can use the legacy ID alias. Watch reads only scalar facts.
              return identity === "canonical" && hasContractSummaryShape(value) ? "cache" : "uncached";
            };
          } else if (path.length === 3 && path[0] === "transactions" && path[2] === "invocations" &&
              isTransactionHash(path[1]) && params.size === 0) {
            const { parseTransactionInvocationTrace } = await import("./contract-relations");
            admission = value => {
              parseTransactionInvocationTrace(value, path[1]);
              // The reader also reconciles the sampled call's ledger, time and outcome.
              return "uncached";
            };
          } else if (path.length === 3 && path[0] === "contracts" && path[2] === "expiry" && params.size === 0) {
            const { parseContractExpirySnapshot } = await import("./contract-expiry");
            parse = value => {
              if (!parseContractExpirySnapshot(value, path[1])) throw new Error("Invalid contract expiry snapshot");
            };
          } else if (path.length === 3 && path[0] === "contracts" && path[2] === "code") {
            const { isContractCodeRequest } = await import("./contract-detail");
            // Code and lifetime readers check the active executable from a separate summary.
            if (isContractCodeRequest(url)) admission = deferWindowAdmission;
          } else if (path.length === 3 && path[0] === "contracts" && path[2] === "invocations") {
            const { contractInvocationRequest, parseContractInvocationPage } = await import("./contract-detail");
            const calls = contractInvocationRequest(url);
            if (calls?.cursor) admission = deferWindowAdmission;
            else if (calls) parse = value => parseContractInvocationPage(value, url);
          } else if (path.length === 3 && path[0] === "contracts" && (path[2] === "statistics" || path[2] === "fees")) {
            const { contractDailyRequest, parseContractDailyRecords } = await import("./contract-analytics");
            const daily = contractDailyRequest(url);
            if (daily) parse = value => parseContractDailyRecords(value, daily.id, daily.range);
          } else if (path.length === 3 && path[0] === "liquidity_pools" && path[2] === "statistics") {
            const { poolStatisticsRequest, parsePoolStatistics } = await import("./pool-statistics");
            const statistics = poolStatisticsRequest(url);
            if (statistics) admission = value => {
              parsePoolStatistics(value, statistics);
              // The current pool's admitted reserves establish the asset pair.
              return "uncached";
            };
          } else if (path.length === 3 && path[0] === "claimable_balances" && path[2] === "operations") {
            const { claimableHistoryRequest, parseClaimableHistoryPage } = await import("./claimable-lifecycle-read");
            const history = claimableHistoryRequest(url);
            if (history) admission = value => {
              parseClaimableHistoryPage(value, history);
              return "uncached";
            };
          } else if (path.length === 1 && path[0] === "liquidity_pools") {
            const { poolDirectoryRequest, parsePoolDirectoryPage } = await import("./pool-directory-read");
            const directory = poolDirectoryRequest(url);
            if (directory?.limit === 50) {
              const { parseAssetMarketPools } = await import("./asset-markets");
              parse = value => parseAssetMarketPools(value, url);
            } else if (directory) parse = value => parsePoolDirectoryPage(value, url);
          } else if (path.length === 1 && path[0] === "transactions" ||
              path.length === 3 && path[0] === "ledgers" && path[2] === "transactions") {
            const { transactionCollectionRequest, parseTransactionCollectionPage } = await import("./transaction-collection-read");
            const transactions = transactionCollectionRequest(url);
            if (transactions?.cursor != null) admission = deferWindowAdmission;
            else if (transactions) parse = value => parseTransactionCollectionPage(value, upstreamUrl);
          } else if (path.length === 3 && path[0] === "ledgers" && path[2] === "operations") {
            const { ledgerOperationRequest, parseLedgerOperationPage } = await import("./ledger-operation-read");
            const ledger = ledgerOperationRequest(url);
            if (ledger?.cursor != null) admission = deferWindowAdmission;
            else if (ledger) parse = value => parseLedgerOperationPage(value, upstreamUrl);
          }
          if (parse) admission = cacheWhenDecoded(parse);
        }
        if (path.length === 2 && path[0] === "claimable_balances") {
          const id = path[1];
          const { isClaimableTerminalRecord } = await import("./claimable-lifecycle-read");
          admission = value => {
            if (isClaimableDetailRecord(value, id)) return "cache";
            if (!hasClaimableBalanceIdentity(value, id)) return "reject";
            if (value.state === "claimed" || value.state === "clawed_back") {
              return isClaimableTerminalRecord(value, id) ? "uncached" : "reject";
            }
            return isClaimableOpenObservation(value) ? "uncached" : "reject";
          };
        }
        if (upstream.ok && path.length === 2 && path[0] === "liquidity_pools" && url.searchParams.size === 0) {
          const id = path[1];
          const { classifyPoolDetail } = await import("./pool-detail");
          if (isPoolId(id)) {
            admission = value => {
              const detail = classifyPoolDetail(value, id);
              if (detail === "verified") return "cache";
              // Major pairs can list a verified ID whose reserves cannot be priced.
              return detail === "incomplete" ? "uncached" : "reject";
            };
          }
        }
        if (upstream.ok && marketLiquidity && liquidityPair) {
          admission = cacheWhenDecoded(value => marketLiquidity.parseMarketLiquidity(value, liquidityPair, startedAt));
        }
        if (upstream.ok && path.length === 1 && path[0] === "trade_aggregations" && liveHead &&
          url.searchParams.get("limit") === "1" && url.searchParams.get("resolution") === String(UTC_DAY_MS)) {
          const { parseMarketHistory } = await import("./market-detail");
          admission = cacheWhenDecoded(value => parseMarketHistory(value, upstreamUrl));
        }
        if (upstream.ok && path.length === 1 && path[0] === "trade_aggregations" &&
          url.searchParams.get("limit") === "100" && url.searchParams.get("resolution") === "900000") {
          const { isTransactionDexRequest, parseTransactionDexHistory } = await import("./transaction-value");
          if (isTransactionDexRequest(url)) admission = cacheWhenDecoded(value => parseTransactionDexHistory(value, upstreamUrl, startedAt));
        }
        if (upstream.ok && globalRecordsRead && url.searchParams.get("limit") === "50" && url.searchParams.get("order") === "desc") {
          const { globalTransferPath, parseGlobalEffectPage, parseGlobalPaymentPage } = await import("./global-transfer-records");
          const feed = path[0] === "payments" ? "payments" : "effects";
          const canonical = globalTransferPath(feed, url.searchParams.get("cursor"));
          if (canonical) {
            const expected = new URL(canonical, ORION_ORIGIN);
            expected.searchParams.sort();
            if (expected.search === url.search) {
              const parse = feed === "payments" ? parseGlobalPaymentPage : parseGlobalEffectPage;
              admission = cacheWhenDecoded(value => parse(value, canonical));
            }
          }
        }
        if (upstream.ok && path.length === 3 && path[2] === "effects" && url.searchParams.get("order") === "asc") {
          const [scope, id] = path, limit = url.searchParams.get("limit");
          const transactionPage = limit === "200" && scope === "transactions" && isTransactionHash(id);
          const scopedPage = limit === "50" && (scope === "ledgers" && parseLedgerSequence(id) !== null ||
            scope === "operations" && operationDetailId(id) !== null);
          if (transactionPage) {
            const { isTransactionEffectsRequest } = await import("./effects");
            // The browser has the parent transaction and its admitted operations.
            if (isTransactionEffectsRequest(url)) admission = deferWindowAdmission;
          } else if (scopedPage) {
            const { parseEffectPage } = await import("./effects");
            admission = cacheWhenDecoded(value => parseEffectPage(value, url.pathname + url.search));
          }
        }
        if (upstream.ok && path.length === 3 && path[0] === "assets" && path[2] === "transfers") {
          const { assetTransferRequestAsset, parseAssetTransfers } = await import("./asset-transfers");
          const asset = assetTransferRequestAsset(url);
          if (asset) admission = cursorRead ? deferWindowAdmission : cacheWhenDecoded(value => parseAssetTransfers(value, asset, url));
        }
        if (upstream.ok && path.length === 4 && path[0] === "assets" && path[2] === "statistics" && path[3] === "transfers") {
          const { assetTransferHistoryRequest, parseAssetTransferHistory } = await import("./asset-aggregates");
          const daily = assetTransferHistoryRequest(url);
          admission = daily
            ? cacheWhenDecoded(value => parseAssetTransferHistory(value, daily.id, daily.window))
            : deferWindowAdmission;
        }
        if (upstream.ok && path.length === 3 && path[0] === "assets" && path[2] === "holders") {
          const { assetHoldersRequest, parseAssetHolders } = await import("./asset-holders");
          const holders = assetHoldersRequest(url);
          if (holders) admission = holders.cursor !== null
            ? deferWindowAdmission
            : cacheWhenDecoded(value => parseAssetHolders(value, holders.id, { path: url }));
        }
        if (upstream.ok && path.length === 4 && path[0] === "assets" && path[2] === "holders" && path[3] === "distribution" && url.searchParams.size === 0) {
          const { holderDistributionRequestAsset, parseAssetHolderDistribution } = await import("./asset-aggregates");
          const asset = holderDistributionRequestAsset(url);
          if (asset) admission = cacheWhenDecoded(value => parseAssetHolderDistribution(value, asset));
        }
        if (upstream.ok && path.length === 3 && path[0] === "liquidity_pools" && path[2] === "operations") {
          const { poolActivityRequest, parsePoolActivityPage } = await import("./pool-activity");
          if (poolActivityRequest(url)) admission = cacheWhenDecoded(value => parsePoolActivityPage(value, url.pathname + url.search));
        }
        let parseTrades: ((value: unknown) => unknown) | undefined;
        if (upstream.ok && path.length === 1 && path[0] === "trades" &&
          url.searchParams.has("base_asset_type") && url.searchParams.has("counter_asset_type")) {
          const { marketTradeRequest, parseMarketTradePage } = await import("./market-detail");
          const request = marketTradeRequest(url);
          if (request) parseTrades = value => parseMarketTradePage(value, request);
        }
        if (upstream.ok && path.length === 3 && path[0] === "liquidity_pools" && path[2] === "trades") {
          const { poolTradeRequest, parsePoolTradeSourcePage } = await import("./pool-trades");
          const request = poolTradeRequest(url);
          if (request) parseTrades = value => parsePoolTradeSourcePage(value, request.id, request.cursor);
        }
        if (parseTrades) admission = cacheWhenDecoded(parseTrades);
        const result = await readJson(upstream, startedAt, ttl, signal, admission);
        if (accountOperationsRead && cursorRead && result.status === 410 && isBeforeHistoryProblem(JSON.parse(result.body))) {
          attempt.reason = "history_boundary";
          const node = readOrionNode(upstream.headers.get(ORION_NODE_HEADER));
          if (node) {
            const { accountActivityOperationsRequest } = await import("./account-activity-read");
            const activity = accountActivityOperationsRequest(url);
            if (activity?.cursor && activity.from === null) result.headers[ORION_NODE_HEADER] = node;
          }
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
        // Live transaction snapshots can exceed 1 MB with XDR. Keep their 2s lease within the same total cache budget.
        const maxCacheCharacters = cexRead || liveSnapshot === "transactions" ? 3_000_000 : 1_000_000;
        if (!epoch?.signal.aborted && upstream.ok && result.expires > now() && result.body.length < maxCacheCharacters) {
          cachedCharacters -= cache.get(cacheKey)?.body.length ?? 0;
          cache.delete(cacheKey); cache.set(cacheKey, result); cachedCharacters += result.body.length;
          while (cache.size > 200 || cachedCharacters > 4000000) {
            const oldest = cache.keys().next().value;
            if (!oldest) break;
            cachedCharacters -= cache.get(oldest)!.body.length;
            cache.delete(oldest);
          }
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
