import { monitoredSections } from "../src/lib/browser-monitoring-location.ts";
import { readBrowserObservationFields } from "../src/lib/browser-observation.ts";
import { monitoringScript, monitoringStylesheet, parseMonitoringFrames, readFrameworkErrorDigest } from "../src/lib/browser-monitoring-policy.ts";
import { monitoringPageTemplates } from "../src/lib/browser-monitoring-location.ts";

const producers = new Map([
  ["stellarchain-explorer", ["mainnet", "explorer"]],
  ["stellarchain-explorer-testnet", ["testnet", "explorer"]],
  ["stellarchain-explorer-futurenet", ["futurenet", "explorer"]],
  ["stellarchain-page-counts", ["mainnet", "page-counts"]],
  ["stellarchain-measurement", ["mainnet", "measurement"]],
]);
const orionHosts = {
  mainnet: "pubnet.stellarchain.io",
  testnet: "testnet.stellarchain.io",
  futurenet: "futurenet.stellarchain.io",
};
const defaultServiceByKind = { explorer: "explorer", "page-counts": "page-counts", measurement: "measurement" };
const knownServices = new Set(["explorer", "explorer-api", "orion-relay", "browser-telemetry", "page-counts", "measurement"]);
const pageRoutes = new Set(["/", ...monitoredSections.map(section => `/${section}`), "/analytics/metrics"]);
const pageTemplates = new Set([
  ...pageRoutes, "/accounts/[id]", "/transactions/[id]", "/operations/[id]", "/effects/[id]", "/ledgers/[id]",
  "/liquidity-pools/[id]", "/claimable-balances/[id]", "/assets/[id]", "/assets/[id]/[view]",
  "/contracts/[id]", "/contracts/[id]/[view]", "/markets/[base]/[counter]", "/markets/[base]/[counter]/trades",
  "/analytics/[category]/[metric]", "/resources/[topic]",
]);
const apiRoutes = new Set([
  "/api/alerts", "/api/asset-logos", "/api/contracts", "/api/contracts/read", "/api/directory", "/api/evidence",
  "/api/federation", "/api/network-epoch", "/api/orion", "/api/telemetry/browser", "/api/telemetry/page", "/api/transaction-meta",
]);
const wrappedApis = new Set([...apiRoutes].filter(route =>
  !["/api/contracts", "/api/telemetry/browser", "/api/telemetry/page"].includes(route),
));
const resources = new Set([
  "root", "accounts", "assets", "cex", "claimable_balances", "contracts", "effects", "fee_stats", "ledgers", "liquidity_pools",
  "markets", "network", "operations", "order_book", "payments", "statistics", "trade_aggregations", "trades", "transactions", "watch",
]);
const operations = new Set([
  "collection", "detail", "related", "effects", "flows", "holders", "operations", "payments", "statistics", "trades",
  "transactions", "transfers", "liquidity", "latest", "candles", "changes",
]);
const reasons = new Set([
  "upstream_http", "rate_limit", "invalid_payload", "transport", "timeout", "relay_error",
  "history_boundary", "epoch_unavailable", "ledger_conflict", "ledger_unverified",
]);
const invocationFailures = new Set([
  "exception", "exceededCpu", "exceededMemory", "scriptNotFound", "resourceLimit", "internalError", "timedOut",
]);
const methods = new Set(["GET", "HEAD", "PUT", "POST", "DELETE", "PATCH", "OPTIONS", "OTHER"]);
const routeTypes = new Set(["render", "route", "action", "proxy"]);
const levels = { info: 9, warn: 13, error: 17 };
const ingestHost = "https://otel.debug.co";
const ordinarySampleRate = 0.01;
const maxRecords = 256;
const maxSpans = 256;
const maxExceptionsPerItem = 6;
const maxChildSpansPerItem = 8;
const sampleRates = new Set([1, ordinarySampleRate]);
const rayPattern = /^[a-f0-9]{16,32}-[a-z]{3}$/i;
const typePattern = /^[A-Za-z_$][A-Za-z0-9_.$:-]{0,79}$/;

const oneOf = (value, choices) => typeof value === "string" && choices.includes(value) ? value : undefined;
const setMember = (value, set) => typeof value === "string" && set.has(value) ? value : undefined;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max ? value : undefined;
const statusCode = value => integer(value, 100, 599);
const duration = value => integer(value, 0, 86_400_000);
const count = value => integer(value, 0, Number.MAX_SAFE_INTEGER);
const timestamp = (value, fallback) => integer(Math.trunc(value), 1, 8_640_000_000_000_000) ?? fallback;
const match = (value, pattern) => typeof value === "string" && pattern.test(value) ? value : undefined;
const statusLevel = status => status >= 500 ? "error" : status === 429 ? "warn" : "info";
const safeOutcome = value => match(value, /^[a-zA-Z]{2,32}$/) ?? "unknown";
const projectVersion = raw => ({
  release: match(raw.release, /^[a-f0-9]{7,40}$/),
  worker_version: match(raw.worker_version, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i),
});

function cleanText(value, maxChars, redactIds = false) {
  if (typeof value !== "string") return undefined;
  let text = value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\bS[A-Z2-7]{55}\b/g, "<seed>")
    .replace(/(https?:\/\/[^\s)"'<>?#]+)(?:\?[^\s)"'<>#]*?)?(?=:\d+:\d+|$|[\s)"'<>])/gi, "$1");
  if (redactIds) text = text.replace(/\b[GC][A-Z2-7]{55}\b/g, "<account>");
  text = text.trim();
  return text ? text.slice(0, maxChars) : undefined;
}

function exceptionDetails(name, message, stack) {
  const type = match(name, typePattern) ?? "Error";
  const cleanMessage = cleanText(message, 1000, true);
  const cleanStack = cleanText(stack, 6000, true);
  if (!cleanMessage && !cleanStack) return undefined;
  return { type, message: cleanMessage ?? type, ...(cleanStack ? { stack: cleanStack } : {}) };
}

const record = (service, event, level, attrs, message, exception) => ({
  service, level, message: message ?? event, exception,
  attrs: { ...attrs, event },
});

function structuredMessage(log) {
  if (!Array.isArray(log?.message) || log.message.length !== 1) return;
  let value = log.message[0];
  if (typeof value === "string" && value.length <= 8192 && value.startsWith("{")) {
    try { value = JSON.parse(value); } catch { return; }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
}

function stackFromFrames(value) {
  const parts = typeof value === "string" ? parseMonitoringFrames(value) : undefined;
  if (!parts?.length) return;
  return parts.map((f, index) => `at frame${index} (https://stellarchain.io${f.path}:${f.line}:${f.column})`).join("\n");
}

function staticAssetPath(value, validator) {
  if (typeof value !== "string" || value.length > 384) return;
  const validated = validator(value);
  if (validated !== value) return;
  try { return new URL(validated).pathname; } catch { return; }
}

function pageCountRecords(raw) {
  if (raw.event === "page_health") {
    const outcome = raw.overdue === true ? "overdue" : "ok";
    return [record("page-counts", raw.event, outcome === "overdue" ? "warn" : "info", {
      outcome, pending: count(raw.pending), failures: count(raw.failures), wait_seconds: count(raw.waitSeconds),
    }, `page_health ${outcome}`)];
  }
  if (raw.event === "page_delivery" && pageTemplates.has(raw.label)) {
    const status = statusCode(raw.status);
    const outcome = status === undefined ? "transport" : status < 300 ? "ok" : status === 429 ? "rate_limited" : "failed";
    return [record("page-counts", raw.event, outcome === "ok" ? "info" : "warn", {
      route: raw.label, outcome, http_status: status, wait_seconds: count(raw.waitSeconds),
    }, `page_delivery ${raw.label} ${outcome}`)];
  }
  if (raw.event !== "page_totals" || !raw.views || typeof raw.views !== "object") return [];
  return Array.from(pageTemplates, route => {
    const views = count(raw.views[route]);
    if (views === undefined) return null;
    const end = count(raw.end);
    const at = end && end % 60_000 === 0 ? end - 1 : undefined;
    return {
      at,
      ...record("page-counts", raw.event, "info", {
        route, views, overflow: count(raw.overflow?.[route]) ?? 0, pending: count(raw.pending),
      }, `page_totals ${route}`),
    };
  }).filter(Boolean);
}

function explorerRecord(raw, network) {
  const { event, service, route } = raw;
  if (service === "explorer-api" && event === "api_request" && apiRoutes.has(route)) {
    const status = statusCode(raw.http_status);
    const elapsed = duration(raw.duration_ms);
    const outcome = oneOf(raw.outcome, ["ok", "slow", "client_error", "rate_limited", "failed"]);
    if (status === undefined || elapsed === undefined || !outcome || !sampleRates.has(raw.sample_rate)) return;
    const method = setMember(raw.method, methods) ?? "OTHER";
    const resource = setMember(raw.resource, resources);
    const operation = setMember(raw.operation, operations);
    return record(service, event, statusLevel(status), {
      route, outcome, http_status: status, duration_ms: elapsed, sample_rate: raw.sample_rate,
      sampled: typeof raw.sampled === "boolean" ? raw.sampled : undefined,
      method, ...(resource && { resource }), ...(operation && { operation }), ...projectVersion(raw),
    }, status >= 400 ? `HTTP ${status}` : `${method} ${route} ${status}`);
  }
  if (service === "explorer" && event === "next_request_failed" && (pageRoutes.has(route) || apiRoutes.has(route))) {
    const routeType = setMember(raw.route_type, routeTypes) ?? "render";
    return record(service, event, "warn", {
      route, outcome: "failed", route_type: routeType,
      digest: readFrameworkErrorDigest({ digest: raw.digest }), ...projectVersion(raw),
    }, `next_request_failed ${routeType} ${route}`);
  }
  if (service === "orion-relay" && event === "orion_relay_read") {
    const outcome = oneOf(raw.outcome, ["failed", "recovered"]);
    if (!outcome || !reasons.has(raw.reason) || !resources.has(raw.resource) || !operations.has(raw.operation)) return;
    return record(service, event, outcome === "failed" ? "warn" : "info", {
      route: "/api/orion", outcome, resource: raw.resource, operation: raw.operation, reason: raw.reason,
      mode: oneOf(raw.mode, ["json", "sse"]), http_status: statusCode(raw.http_status), upstream_status: statusCode(raw.latestStatus ?? raw.upstream_status),
      retry_status: statusCode(raw.retry_status), duration_ms: duration(raw.duration_ms), occurrences: count(raw.occurrences),
    }, `orion_relay_read ${outcome} ${raw.resource} ${raw.operation} ${raw.reason}`);
  }
  if (network !== "mainnet" || service !== "browser-telemetry") return;
  if (event === "telemetry_delivery_failed") {
    const reason = oneOf(raw.reason, ["configuration", "rate_limiter", "upstream_timeout", "upstream_network", "upstream_http"]);
    if (reason) return record(service, event, "warn", { reason, http_status: statusCode(raw.http_status) }, `telemetry_delivery_failed ${reason}`);
    return;
  }
  if (!monitoringPageTemplates.has(route)) return;
  const fields = readBrowserObservationFields(event, raw);
  if (!fields) return;
  const issueBrowserError = event === "browser_error" && Boolean(fields.error_type);
  const level = issueBrowserError
    ? "error"
    : event === "orion_read_failed" || event === "browser_error" || event === "workflow_failed" ||
        event === "script_load_attempt_failed" || event === "stylesheet_load_failed" || warningLevel(event) ? "warn" : "info";
  const script = event === "script_load_attempt_failed" || event === "browser_error"
    ? staticAssetPath(fields.script, monitoringScript)
    : undefined;
  const stylesheet = event === "stylesheet_load_failed" ? staticAssetPath(fields.stylesheet, monitoringStylesheet) : undefined;
  const cleanFields = { ...fields };
  delete cleanFields.script;
  delete cleanFields.stylesheet;
  let message = event;
  let exception;
  if (event === "browser_error") {
    message = `browser_error ${fields.kind}${fields.error_type ? ` ${fields.error_type}` : ""} on ${route}`;
    if (issueBrowserError) {
      const stack = stackFromFrames(fields.frames);
      exception = { type: fields.error_type, message, ...(stack && { stack }) };
    }
  } else if (event === "script_load_attempt_failed" || event === "stylesheet_load_failed") {
    message = `${event} on ${route}`;
  } else if (event === "workflow_failed") {
    message = `workflow_failed ${fields.workflow} ${fields.stage}`;
  } else if (event === "orion_read_failed") {
    message = `orion_read_failed ${fields.resource} ${fields.outcome}`;
  } else if (event === "query_impact") {
    message = `query_impact ${fields.resource} ${fields.state}`;
  } else if (event === "live_feed") {
    message = `live_feed ${fields.state}`;
  }
  return {
    ...record(service, event, level, {
      ...cleanFields, ...(script && { script }), ...(stylesheet && { stylesheet }), route, ...projectVersion(raw),
      http_status: statusCode(Number(fields.http_status)), duration_ms: duration(Number(fields.duration_ms)),
    }, message, exception),
  };
}

function warningLevel(event) {
  return event === "poor_web_vital" || event === "live_feed" || event === "query_impact";
}

function requestRoute(item, service) {
  if (service === "measurement") return "/frame";
  try {
    const { pathname } = new URL(item.event?.request?.url);
    const [, first, second, third] = pathname.split("/", 4);
    const route = first === "api" ? `/api/${second}` : `/${first}`;
    if (route === "/api/contracts" && third === "read") return "/api/contracts/read";
    if (first === "api" ? apiRoutes.has(route) : pageRoutes.has(route)) return route;
  } catch { /* An invocation may not have an HTTP request. */ }
}

function triggerInfo(item) {
  const event = item.event;
  if (event?.request) return { trigger: "http" };
  if (event && (typeof event.cron === "string" || event.scheduledTime !== undefined)) {
    const cron = match(event.cron, /^[0-9*,/\- ]{1,64}$/);
    return { trigger: "cron", ...(cron ? { cron } : {}) };
  }
  if (event && (event.queue !== undefined || event.queueName !== undefined || event.batchSize !== undefined)) return { trigger: "queue" };
  return { trigger: event ? "event" : "unknown" };
}

function invocationRecords(item, service, records, uniformSample, hasExceptionLogs, route) {
  const status = statusCode(item.event?.response?.status);
  const { trigger, cron } = triggerInfo(item);
  const cpuMs = count(Math.round(item.cpuTime));
  const wallMs = count(Math.round(item.wallTime));
  const timings = { ...(cpuMs !== undefined ? { cpu_time_ms: cpuMs } : {}), ...(wallMs !== undefined ? { wall_time_ms: wallMs } : {}) };
  if (invocationFailures.has(item.outcome)) {
    if (hasExceptionLogs) return [];
    const outcome = safeOutcome(item.outcome);
    return [record(service, "worker_invocation_failed", "error", {
      ...(route && { route }), outcome, http_status: status, trigger, sample_rate: 1, sampled: uniformSample, ...timings,
    }, `worker_invocation_failed ${outcome}`)];
  }
  if (trigger !== "http") {
    const outcome = safeOutcome(item.outcome);
    if (!uniformSample && outcome === "ok") return [];
    return [record(service, "worker_job", outcome === "ok" ? "info" : "warn", {
      trigger, ...(cron && { cron }), outcome, sample_rate: uniformSample ? ordinarySampleRate : 1, sampled: uniformSample, ...timings,
    }, `worker_job ${trigger} ${outcome}`)];
  }
  if (!route || status === undefined) return [];
  const important = status === 429 || status >= 500;
  if (wrappedApis.has(route) && (!important || records.some(entry => entry.attrs.event === "api_request"))) return [];
  if (!important && !uniformSample) return [];
  const method = setMember(item.event?.request?.method, methods) ?? "OTHER";
  return [record(service, "worker_request", statusLevel(status), {
    route, method, outcome: status >= 500 ? "failed" : status === 429 ? "rate_limited" : "ok",
    http_status: status, sample_rate: uniformSample ? ordinarySampleRate : 1, sampled: uniformSample, trigger, ...timings,
  }, status >= 400 ? `HTTP ${status}` : `${method} ${route} ${status}`)];
}

function attributes(values) {
  return Object.entries(values).flatMap(([key, value]) => {
    switch (typeof value) {
      case "string": return value ? [{ key, value: { stringValue: value } }] : [];
      case "boolean": return [{ key, value: { boolValue: value } }];
      case "number": return Number.isFinite(value) ? [{ key, value: { doubleValue: value } }] : [];
      default: return [];
    }
  });
}

const nanoTime = ms => String(BigInt(Math.round(ms)) * 1_000_000n);
const identity = () => crypto.randomUUID().replaceAll("-", "");
const scope = { name: "stellarchain.observability" };
const resource = (service, network, release) => ({
  attributes: attributes({ "service.name": service, "deployment.environment.name": network, ...(release && { "service.version": release }) }),
});

function requestSpan(root, traceId, spanId, requestId, uniform) {
  const { route, method, http_status: status, duration_ms: elapsed } = root.attrs;
  const start = root.at - Math.min(root.at, elapsed);
  const spanAttrs = {
    event: "api_request_span", "http.route": route, sampled: uniform, sample_rate: uniform ? ordinarySampleRate : 1, requestId,
    ...(method ? { "http.request.method": method } : {}),
    ...(status !== undefined ? { "http.response.status_code": status } : {}),
    ...(root.attrs.resource ? { resource: root.attrs.resource } : {}),
    ...(root.attrs.operation ? { operation: root.attrs.operation } : {}),
  };
  return {
    traceId, spanId, name: method ? `${method} ${route}` : route, kind: 2,
    startTimeUnixNano: nanoTime(start), endTimeUnixNano: nanoTime(root.at),
    status: { code: status !== undefined && status >= 500 ? 2 : 0 },
    attributes: attributes(spanAttrs),
  };
}

function exceptionSpan(at, elapsed, traceId, spanId, requestId, route, status) {
  const durationMs = duration(elapsed) ?? 1;
  return {
    traceId, spanId, name: route ? `invoke ${route}` : "worker invocation", kind: 2,
    startTimeUnixNano: nanoTime(at - Math.min(at, durationMs)), endTimeUnixNano: nanoTime(at),
    status: { code: 2 },
    attributes: attributes({
      sampled: false, requestId, ...(route ? { "http.route": route } : {}),
      ...(status !== undefined ? { "http.response.status_code": status } : {}),
    }),
  };
}

function orionClientSpans(records, traceId, parentSpanId, requestId, dataset, sampled) {
  const host = orionHosts[dataset] ?? orionHosts.mainnet;
  const out = [];
  for (const entry of records) {
    if (out.length >= maxChildSpansPerItem) break;
    if (entry.attrs.event !== "orion_relay_read" || !entry.attrs.resource || !entry.attrs.operation) continue;
    const elapsed = entry.attrs.duration_ms ?? 0;
    const end = Math.trunc(entry.at);
    const spanAttrs = {
      "server.address": host, "peer.service": host, "http.request.method": "GET",
      resource: entry.attrs.resource, operation: entry.attrs.operation, reason: entry.attrs.reason, outcome: entry.attrs.outcome,
      sampled, requestId,
      ...(entry.attrs.upstream_status !== undefined ? { "http.response.status_code": entry.attrs.upstream_status } : {}),
      ...(entry.attrs.occurrences !== undefined ? { occurrences: entry.attrs.occurrences } : {}),
    };
    out.push({
      traceId, spanId: identity().slice(0, 16), parentSpanId,
      name: `Orion ${entry.attrs.resource} ${entry.attrs.operation}`, kind: 3,
      startTimeUnixNano: nanoTime(end - elapsed), endTimeUnixNano: nanoTime(end),
      status: { code: entry.attrs.outcome === "failed" ? 2 : 0 },
      attributes: attributes(spanAttrs),
    });
  }
  return out;
}

function logRecord(entry, dataset, requestId, correlation, spanLink) {
  const exceptionAttrs = entry.exception
    ? {
        "exception.type": entry.exception.type,
        ...(entry.exception.message && { "exception.message": entry.exception.message }),
        ...(entry.exception.stack && { "exception.stacktrace": entry.exception.stack }),
      }
    : {};
  return {
    timeUnixNano: nanoTime(entry.at), severityNumber: levels[entry.level], severityText: entry.level,
    eventName: entry.attrs.event,
    body: { stringValue: entry.message },
    attributes: attributes({ ...entry.attrs, environment: dataset, requestId, ...correlation, ...exceptionAttrs }),
    ...(spanLink && { traceId: spanLink.traceId, spanId: spanLink.spanId }),
  };
}

export function tailPayloads(items, random = Math.random, now = Date.now) {
  const datasets = new Map();
  const fallbackAt = now();
  let kept = 0;
  for (const item of items.slice(0, maxRecords)) {
    if (kept >= maxRecords) break;
    const producer = producers.get(item?.scriptName);
    if (!producer) continue;
    const [network, kind] = producer;
    const defaultService = defaultServiceByKind[kind] ?? "explorer";
    const uniformSample = random() < ordinarySampleRate;
    const { trigger } = triggerInfo(item);
    const route = requestRoute(item, kind);
    const status = statusCode(item.event?.response?.status);
    const requestHeaderRay = item.event?.request?.headers?.["cf-ray"] ?? item.event?.request?.headers?.["CF-Ray"];
    let ray = match(requestHeaderRay, rayPattern);
    const rawLogs = Array.isArray(item.logs) ? item.logs.slice(0, 64) : [];
    const invocationAt = timestamp(item.eventTimestamp, fallbackAt);
    const parsedLogs = [];
    for (const log of rawLogs) {
      const raw = structuredMessage(log);
      if (!raw) continue;
      parsedLogs.push({ raw, at: timestamp(log.timestamp, invocationAt) });
      if (!ray && typeof raw.cf_ray === "string" && rayPattern.test(raw.cf_ray)) ray = raw.cf_ray;
    }
    const cfRay = ray ? `${ray.split("-")[0].toLowerCase()}-${ray.split("-")[1].toUpperCase()}` : undefined;
    const requestId = cfRay ?? identity();
    const colo = match(item.event?.request?.cf?.colo, /^[A-Z]{3}$/);
    const country = match(item.event?.request?.headers?.["cf-ipcountry"] ?? item.event?.request?.headers?.["CF-IPCountry"], /^[A-Za-z]{2}$/)?.toUpperCase();
    const correlation = { ...(cfRay && { cf_ray: cfRay }), ...(colo && { colo }), ...(country && { country }) };

    const records = [];
    let uncaughtFailureCount = 0;
    const uncaughtFailureMessages = new Set();
    const itemFailed = invocationFailures.has(item.outcome);
    for (const exception of Array.isArray(item.exceptions) ? item.exceptions.slice(0, maxExceptionsPerItem) : []) {
      if (records.length >= maxRecords) break;
      const details = exceptionDetails(exception?.name, exception?.message, exception?.stack);
      if (!details) continue;
      if (itemFailed) {
        uncaughtFailureCount++;
        uncaughtFailureMessages.add(details.message);
      }
      records.push({
        ...record(defaultService, itemFailed ? "worker_invocation_failed" : "worker_async_exception", itemFailed ? "error" : "warn", {
          ...(route && { route }), outcome: safeOutcome(item.outcome ?? "exception"), trigger,
          http_status: status, sample_rate: 1, sampled: uniformSample,
        }, `${details.type}: ${details.message}`, itemFailed ? details : undefined),
        at: timestamp(exception.timestamp, invocationAt),
      });
    }
    for (const { raw, at } of parsedLogs) {
      const projected = kind === "page-counts" ? pageCountRecords(raw) : kind === "explorer" ? [explorerRecord(raw, network)] : [];
      for (const entry of projected) {
        if (!entry || kept + records.length >= maxRecords) continue;
        records.push({ ...entry, at: entry.at > 0 && entry.at <= at ? entry.at : at });
      }
    }
    let loggedExceptions = 0;
    for (let index = 0; index < rawLogs.length && loggedExceptions < maxExceptionsPerItem; index++) {
      const errorInfo = rawLogs[index]?.errorInfo;
      if (!Array.isArray(errorInfo)) continue;
      for (const info of errorInfo) {
        if (loggedExceptions >= maxExceptionsPerItem || kept + records.length >= maxRecords) break;
        const details = exceptionDetails(info?.name, info?.message, info?.stack);
        if (!details) continue;
        // Pipe teardown after client abort and errors already reported by item.exceptions are not new bugs.
        if (details.message === "failed to pipe response") continue;
        if (itemFailed && uncaughtFailureMessages.has(details.message)) continue;
        const raw = structuredMessage(rawLogs[index]);
        const logService = raw && knownServices.has(raw.service) ? raw.service : defaultService;
        loggedExceptions++;
        records.push({
          ...record(logService, "console_exception", "error", {
            ...(route && { route }), trigger, sample_rate: 1, sampled: uniformSample,
          }, `${details.type}: ${details.message}`, details),
          at: timestamp(rawLogs[index]?.timestamp, invocationAt),
        });
      }
    }

    const invocation = invocationRecords(item, defaultService, records, uniformSample, uncaughtFailureCount > 0, route);
    for (const entry of invocation) {
      if (kept + records.length >= maxRecords) break;
      records.push({ ...entry, at: invocationAt });
    }
    if (!records.length) continue;
    kept += records.length;

    if (!datasets.has(network)) datasets.set(network, { logs: new Map(), spanGroups: new Map() });
    const bucket = datasets.get(network);
    const { logs, spanGroups } = bucket;
    const root = records.find(entry => entry.attrs.event === "api_request" && entry.attrs.sampled === true);
    let spanLink;
    if (root) {
      const traceId = identity();
      const spanId = identity().slice(0, 16);
      spanLink = { traceId, spanId };
      if (!spanGroups.has("explorer-api")) spanGroups.set("explorer-api", []);
      const list = spanGroups.get("explorer-api");
      if (list.length < maxSpans) {
        list.push(requestSpan(root, traceId, spanId, requestId, true));
        for (const child of orionClientSpans(records, traceId, spanId, requestId, network, true)) {
          if (list.length < maxSpans) list.push(child);
        }
      }
    } else if (uncaughtFailureCount > 0) {
      const traceId = identity();
      const spanId = identity().slice(0, 16);
      spanLink = { traceId, spanId };
      const serviceForRoot = defaultService === "page-counts" ? "page-counts" : defaultService;
      if (!spanGroups.has(serviceForRoot)) spanGroups.set(serviceForRoot, []);
      const list = spanGroups.get(serviceForRoot);
      if (list.length < maxSpans) {
        list.push(exceptionSpan(invocationAt, Number.isFinite(item.wallTime) ? Math.round(item.wallTime) : undefined, traceId, spanId, requestId, route, status));
        for (const child of orionClientSpans(records, traceId, spanId, requestId, network, false)) {
          if (list.length < maxSpans) list.push(child);
        }
      }
    }

    for (const entry of records) {
      if (!logs.has(entry.service)) logs.set(entry.service, []);
      logs.get(entry.service).push(logRecord(entry, network, requestId, correlation, spanLink));
    }
  }
  return Array.from(datasets, ([dataset, { logs, spanGroups }]) => {
    const spans = Array.from(spanGroups.entries()).flatMap(([service, list]) => list.length
      ? [{ resource: resource(service, dataset), scopeSpans: [{ scope, spans: list }] }]
      : []);
    return {
      dataset,
      logs: { resourceLogs: Array.from(logs, ([service, logRecords]) => ({
        resource: resource(service, dataset), scopeLogs: [{ scope, logRecords }],
      })) },
      traces: spans.length ? { resourceSpans: spans } : undefined,
    };
  });
}

async function postSignal(dataset, signal, payload, token, fetcher) {
  try {
    const response = await fetcher(`${ingestHost}/v1/${signal}`, {
      method: "POST", headers: {
        "content-type": "application/json", "x-loglane-dataset": dataset, "x-loglane-token": token,
      },
      body: JSON.stringify(payload), redirect: "manual", signal: AbortSignal.timeout(3000),
    });
    await response.body?.cancel();
    if (!response.ok) console.warn({ event: "loglane_export_failed", dataset, signal, http_status: response.status });
  } catch {
    console.warn({ event: "loglane_export_failed", dataset, signal, reason: "transport" });
  }
}

async function send(items, env) {
  const tokens = {
    mainnet: env.LOGLANE_MAINNET_INGEST_TOKEN,
    testnet: env.LOGLANE_TESTNET_INGEST_TOKEN,
    futurenet: env.LOGLANE_FUTURENET_INGEST_TOKEN,
  };
  if (!Object.values(tokens).some(token => /^lli_\S+$/.test(token ?? ""))) return;
  const fetcher = env.LOGLANE_INGEST ? env.LOGLANE_INGEST.fetch.bind(env.LOGLANE_INGEST) : fetch;
  await Promise.all(tailPayloads(items).flatMap(({ dataset, logs, traces }) => {
    const token = tokens[dataset];
    if (!/^lli_\S+$/.test(token ?? "")) return [];
    return [
      postSignal(dataset, "logs", logs, token, fetcher),
      ...(traces ? [postSignal(dataset, "traces", traces, token, fetcher)] : []),
    ];
  }));
}

const worker = {
  tail(items, env, ctx) {
    ctx.waitUntil(send(items, env).catch(() => {
      console.warn({ event: "loglane_export_failed", reason: "collector" });
    }));
  },
};

export default worker;
