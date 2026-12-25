import assert from "node:assert/strict";
import { test } from "node:test";
import tailWorker, { tailPayloads } from "../workers/loglane-tail.mjs";

const at = 1_800_000_000_000;
const now = () => at;
const sentinel = "private-search-account-body-and-secret";
const ray = "1a2b3c4d5e6f7080-LHR";
const apiLog = {
  event: "api_request", service: "explorer-api", route: "/api/orion", method: "GET",
  http_status: 503, duration_ms: 245, outcome: "failed", sample_rate: 1, sampled: false, network: "mainnet",
  release: "cd123abc", cf_ray: sentinel, body: sentinel, headers: { cookie: sentinel }, error: sentinel,
};

function invocation(
  scriptName: string,
  logs: unknown[],
  url = "https://stellarchain.io/api/orion",
  overrides: Record<string, unknown> = {},
) {
  return {
    scriptName,
    outcome: "ok",
    cpuTime: 12,
    wallTime: 260,
    eventTimestamp: at - 10,
    event: {
      request: { url, method: "GET", headers: { authorization: sentinel, referer: sentinel }, cf: { colo: "LHR" } },
      response: { status: 200, headers: { "set-cookie": sentinel } },
    },
    exceptions: [],
    ...overrides,
    logs: logs.map(log => typeof log === "object" && log !== null && "message" in log ? log : ({ message: [log], timestamp: at })),
  };
}

type Value = { stringValue?: string; doubleValue?: number; boolValue?: boolean };
type Attributes = Array<{ key: string; value: Value }>;
type LogRecord = { attributes: Attributes; body?: { stringValue?: string }; traceId?: string; spanId?: string; severityText?: string };
const values = (attributes: Attributes) => Object.fromEntries(
  attributes.map(({ key, value }) => [key, value.stringValue ?? value.doubleValue ?? value.boolValue]),
);
const logValues = (log: LogRecord) => values(log.attributes);

function groups(payload: { logs?: { resourceLogs?: Array<{ resource: { attributes: Attributes }; scopeLogs: Array<{ logRecords: LogRecord[] }> }> } }, service: string) {
  const group = payload.logs?.resourceLogs?.find(g => values(g.resource.attributes)["service.name"] === service);
  return group?.scopeLogs.flatMap(scope => scope.logRecords) ?? [];
}

function allLogs(payload: { logs?: { resourceLogs?: Array<{ scopeLogs: Array<{ logRecords: LogRecord[] }> }> } }) {
  return (payload.logs?.resourceLogs ?? []).flatMap(group => group.scopeLogs.flatMap(scope => scope.logRecords));
}

type SpanShape = {
  kind: number; name: string; traceId: string; spanId: string; parentSpanId?: string;
  startTimeUnixNano: string; endTimeUnixNano: string; status: { code: number }; attributes: Attributes;
};
function spans(payload: { traces?: { resourceSpans: Array<{ scopeSpans: Array<{ spans: SpanShape[] }> }> } }): SpanShape[] {
  return (payload.traces?.resourceSpans ?? []).flatMap(rs => rs.scopeSpans.flatMap(s => s.spans));
}

test("uniform sampled api_request emits an unbiased span, linked logs, requestId and child Orion client spans", () => {
  const sampledApi = {
    ...apiLog, http_status: 200, outcome: "ok", sample_rate: 0.01, sampled: true,
    cf_ray: ray, resource: "accounts", operation: "operations",
  };
  const relayNotice = {
    service: "orion-relay", event: "orion_relay_read", outcome: "failed", reason: "upstream_http",
    resource: "accounts", operation: "operations", mode: "json", http_status: 503, latestStatus: 503,
    duration_ms: 120, occurrences: 3, cf_ray: ray,
  };
  const item = invocation("stellarchain-explorer-futurenet", [sampledApi, relayNotice], "https://stellarchain-explorer-futurenet.stellarchain.workers.dev/api/orion/accounts/G/operations?cursor=secret", {
    event: {
      request: { url: "https://stellarchain-explorer-futurenet.stellarchain.workers.dev/api/orion/accounts/G/operations?cursor=secret", method: "GET", headers: { "cf-ray": ray, "cf-ipcountry": "de" }, cf: { colo: "FRA" } },
      response: { status: 200 },
    },
  });
  const [futurenet] = tailPayloads([item], () => 0.5, now);
  assert.equal(futurenet.dataset, "futurenet");

  const apiRecord = groups(futurenet, "explorer-api")[0];
  const apiAttrs = logValues(apiRecord);
  assert.equal(apiAttrs.requestId, ray);
  assert.equal(apiAttrs.cf_ray, ray);
  assert.equal(apiAttrs.colo, "FRA");
  assert.equal(apiAttrs.country, "DE");
  assert.equal(apiAttrs.resource, "accounts");
  assert.equal(apiAttrs.operation, "operations");
  assert.equal(apiRecord.body?.stringValue, "GET /api/orion 200");

  const relayRecord = groups(futurenet, "orion-relay")[0];
  assert.equal(relayRecord.severityText, "warn");
  assert.equal(relayRecord.traceId, apiRecord.traceId, "same-invocation relay logs link to the trace");

  const allSpans = spans(futurenet);
  assert.equal(allSpans.length, 2);
  const server = allSpans.find(span => span.kind === 2)!;
  const client = allSpans.find(span => span.kind === 3)!;
  assert.equal(server.name, "GET /api/orion");
  assert.equal(server.traceId, apiRecord.traceId);
  assert.equal(apiRecord.spanId, server.spanId);
  assert.equal(client.parentSpanId, server.spanId);
  assert.equal(client.traceId, server.traceId);
  const clientAttrs = values(client.attributes);
  assert.equal(clientAttrs["server.address"], "futurenet.stellarchain.io");
  assert.equal(clientAttrs["http.response.status_code"], 503);
  assert.equal(client.status.code, 2);
  assert.equal(Number(BigInt(client.endTimeUnixNano) - BigInt(client.startTimeUnixNano)), 120_000_000);
  assert.doesNotMatch(JSON.stringify(futurenet), new RegExp(sentinel));
  assert.doesNotMatch(JSON.stringify(futurenet), /cursor=secret/);
});

test("unsampled api_request emits no span and no dangling traceId while keeping requestId and HTTP status message", () => {
  const item = invocation("stellarchain-explorer", [{ ...apiLog, cf_ray: ray }], "https://stellarchain.io/api/orion/ledgers?cursor=secret");
  const [mainnet] = tailPayloads([item], () => 0.5, now);
  assert.equal(mainnet.traces, undefined, "unsampled HTTP errors never bias entry spans");
  const [api] = groups(mainnet, "explorer-api");
  const attrs = logValues(api);
  assert.equal(api.traceId, undefined);
  assert.equal(api.spanId, undefined);
  assert.equal(attrs.requestId, ray);
  assert.equal(attrs.cf_ray, ray);
  assert.equal(attrs.http_status, 503);
  assert.equal(attrs.duration_ms, 245);
  assert.equal(api.body?.stringValue, "HTTP 503", "HTTP status messages match GENERIC_ERRORS and never open bogus issues");
  assert.equal(attrs["exception.message"], undefined);
  assert.doesNotMatch(JSON.stringify(mainnet), new RegExp(sentinel));
});

test("uncaught exceptions and errorInfo create scrubbed exception logs, link to a real trace and dedupe generic failure", () => {
  const accountId = `G${"A".repeat(55)}`;
  const item = invocation("stellarchain-explorer", [
    { ...apiLog, cf_ray: ray },
    { message: ["boom"], timestamp: at, errorInfo: [{ name: "RangeError", message: "bad index", stack: "RangeError: bad index\n    at f (worker.js:3:1)" }] },
  ], "https://stellarchain.io/api/orion", {
    outcome: "exception",
    exceptions: [{
      name: "TypeError", message: `cannot read ${accountId} at https://stellarchain.io/x?token=supersecret`,
      stack: `TypeError: x\n    at https://stellarchain.io/_next/static/chunks/a.js?foo=bar123:10:5\n    at fn (worker.js:2:3)\n    at seed ${`S${"B".repeat(55)}`}`,
      timestamp: at,
    }],
  });
  const [mainnet] = tailPayloads([item], () => 0.5, now);
  const logs = allLogs(mainnet);
  const runtimeFailure = logs.filter(log => logValues(log).event === "worker_invocation_failed");
  assert.equal(runtimeFailure.length, 1, "no duplicate generic failure record beside exception logs");
  const excAttrs = logValues(runtimeFailure[0]);
  assert.equal(excAttrs["exception.type"], "TypeError");
  assert.match(String(excAttrs["exception.message"]), /<account>/);
  assert.doesNotMatch(String(excAttrs["exception.message"]), new RegExp(accountId));
  assert.doesNotMatch(String(excAttrs["exception.stacktrace"]), /bar123|supersecret|BB[A-Z2-7]{50}/);
  assert.match(String(excAttrs["exception.stacktrace"]), /a\.js:10:5/);
  assert.equal(excAttrs.outcome, "exception");

  const consoleExceptions = logs.filter(log => logValues(log).event === "console_exception");
  assert.equal(consoleExceptions.length, 1);
  assert.equal(logValues(consoleExceptions[0])["exception.type"], "RangeError");

  const rootSpans = spans(mainnet).filter(span => span.kind === 2);
  assert.equal(rootSpans.length, 1, "uncaught exceptions still get a trace to open");
  assert.equal(runtimeFailure[0].traceId, rootSpans[0].traceId);
  assert.equal(consoleExceptions[0].traceId, rootSpans[0].traceId);
  assert.doesNotMatch(JSON.stringify(mainnet), /supersecret|bar123/);

  const cpuKill = invocation("stellarchain-explorer", [], "https://stellarchain.io/tools/xyz", { outcome: "exceededCpu" });
  const [cpuRun] = tailPayloads([cpuKill], () => 0.5, now);
  const cpuLogs = allLogs(cpuRun).filter(log => logValues(log).event === "worker_invocation_failed");
  assert.equal(cpuLogs.length, 1);
  assert.equal(logValues(cpuLogs[0]).outcome, "exceededCpu");
  assert.equal(logValues(cpuLogs[0]).cpu_time_ms, 12);
  assert.equal(logValues(cpuLogs[0]).wall_time_ms, 260);
  assert.equal(cpuLogs[0].traceId, undefined);

  const asyncOnly = invocation("stellarchain-explorer", [], "https://stellarchain.io/api/orion", {
    outcome: "ok",
    exceptions: [{ name: "Error", message: "Network connection lost.", timestamp: at }],
  });
  const [asyncRun] = tailPayloads([asyncOnly], () => 0.5, now);
  const asyncLogs = allLogs(asyncRun);
  assert.equal(asyncLogs.filter(log => logValues(log).event === "worker_invocation_failed").length, 0, "200 OK invocations never count as failed");
  const asyncExc = asyncLogs.filter(log => logValues(log).event === "worker_async_exception");
  assert.equal(asyncExc.length, 1);
  assert.equal(asyncExc[0].severityText, "warn");
  assert.equal(logValues(asyncExc[0])["exception.message"], undefined, "async warnings do not open issues");
  assert.equal(spans(asyncRun).length, 0, "async warnings do not add error entry spans to Services");
});

test("browser signals keep levels clean of false issues, asset paths bounded, and cron jobs emit worker_job", () => {
  const items = [
    invocation("stellarchain-explorer", [
      { service: "browser-telemetry", event: "orion_read_failed", route: "/accounts", resource: "accounts", outcome: "timeout",
        duration_ms: "3000", http_status: "504", cf_ray: ray, href: sentinel },
      { service: "browser-telemetry", event: "web_vital_sample", route: "/accounts", metric: "LCP", value: 1500, sampled: true },
      { service: "browser-telemetry", event: "browser_error", route: "/accounts", kind: "script_error", error_type: "TypeError" },
      { service: "browser-telemetry", event: "browser_error", route: "/transactions", kind: "script_error" },
      { service: "browser-telemetry", event: "browser_error", route: "/transactions", kind: "chunk_load_failed",
        script: "https://stellarchain.io/_next/static/chunks/page-abc.js" },
      { service: "browser-telemetry", event: "browser_error", route: `/accounts/${sentinel}`, kind: "script_error" },
      { service: "browser-telemetry", event: "script_load_attempt_failed", route: "/accounts",
        script: "https://stellarchain.io/_next/static/chunks/app/page-abc123def456.js" },
      { service: "browser-telemetry", event: "stylesheet_load_failed", route: "/transactions",
        stylesheet: "https://stellarchain.io/_next/static/css/app-abc123.css" },
    ], "https://stellarchain.io/accounts/G?search=sentinel"),
    invocation("stellarchain-page-counts", [
      JSON.stringify({ event: "page_totals", views: { "/accounts/[id]": 5, [`/accounts/${sentinel}`]: 10 }, overflow: { "/accounts/[id]": 1 } }),
    ], "", { event: { type: "scheduled", cron: "* * * * *", scheduledTime: at }, eventTimestamp: at }),
  ];
  const [mainnet] = tailPayloads(items, () => 0, now);
  const browser = groups(mainnet, "browser-telemetry");
  const byEvent = (name: string) => browser.filter(log => logValues(log).event === name);
  assert.equal(byEvent("orion_read_failed")[0].severityText, "warn");
  assert.equal(logValues(byEvent("orion_read_failed")[0]).cf_ray, ray);
  assert.equal(byEvent("orion_read_failed")[0].traceId, undefined, "unsampled request logs do not link to empty traces");
  assert.equal(byEvent("web_vital_sample")[0].severityText, "info");
  assert.equal(logValues(byEvent("web_vital_sample")[0]).sampled, true);
  assert.equal(byEvent("browser_error").length, 3);
  const typed = byEvent("browser_error").find(log => logValues(log).route === "/accounts" && logValues(log).kind === "script_error")!;
  assert.equal(typed.severityText, "error");
  assert.equal(logValues(typed)["exception.type"], "TypeError");
  const untyped = byEvent("browser_error").find(log => logValues(log).kind === "script_error" && logValues(log).route === "/transactions")!;
  assert.equal(untyped.severityText, "warn");
  assert.equal(logValues(untyped)["exception.type"], undefined);
  assert.equal(logValues(untyped)["exception.message"], undefined);
  const chunk = byEvent("browser_error").find(log => logValues(log).kind === "chunk_load_failed")!;
  assert.equal(chunk.severityText, "warn", "deploy-skew chunk failures feed alerts without opening Issues");
  assert.equal(logValues(chunk)["exception.type"], undefined);
  assert.equal(logValues(chunk)["exception.message"], undefined);
  assert.equal(logValues(chunk).script, "/_next/static/chunks/page-abc.js");
  const attempt = byEvent("script_load_attempt_failed")[0];
  assert.equal(attempt.severityText, "warn");
  assert.equal(logValues(attempt).script, "/_next/static/chunks/app/page-abc123def456.js");
  assert.equal(logValues(attempt)["exception.type"], undefined);
  assert.equal(logValues(attempt)["exception.message"], undefined);
  assert.equal(attempt.body?.stringValue, "script_load_attempt_failed on /accounts");
  const sheet = byEvent("stylesheet_load_failed")[0];
  assert.equal(sheet.severityText, "warn");
  assert.equal(logValues(sheet).stylesheet, "/_next/static/css/app-abc123.css");
  assert.equal(logValues(sheet)["exception.type"], undefined);
  assert.doesNotMatch(JSON.stringify(mainnet), /https:\/\/stellarchain\.io\/_next\//, "asset attributes store pathnames only");

  const counts = groups(mainnet, "page-counts");
  const job = counts.find(log => logValues(log).event === "worker_job");
  assert.ok(job, "cron invocation produces a worker_job record");
  assert.equal(logValues(job).trigger, "cron");
  assert.equal(logValues(job).cron, "* * * * *");
  assert.equal(mainnet.traces, undefined);
  assert.doesNotMatch(JSON.stringify(mainnet), new RegExp(sentinel));
});

test("export uses only configured datasets and authenticated OTLP endpoints and warns without throwing on failures", async context => {
  const captured: Request[] = [];
  const fetchMock = context.mock.method(globalThis, "fetch", (url: string, options: RequestInit) => {
    captured.push(new Request(url, options));
    return Promise.resolve(new Response(null, { status: 200 }));
  });
  const warn = context.mock.method(console, "warn", () => {});
  const sampledTestnet = { ...apiLog, http_status: 200, outcome: "ok", sampled: true, sample_rate: 0.01, cf_ray: ray };
  const items = [
    invocation("stellarchain-explorer", [apiLog]),
    invocation("stellarchain-explorer-testnet", [sampledTestnet], "https://stellarchain-explorer-testnet.stellarchain.workers.dev/api/orion"),
  ];
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (task: Promise<unknown>) => { pending.push(task); } };
  tailWorker.tail(items, {}, ctx);
  await Promise.all(pending);
  assert.equal(captured.length, 0);

  tailWorker.tail(items, { LOGLANE_TESTNET_INGEST_TOKEN: "lli_test-only" }, ctx);
  await Promise.all(pending);
  assert.deepEqual(captured.map(request => new URL(request.url).pathname), ["/v1/logs", "/v1/traces"]);
  for (const request of captured) {
    assert.equal(new URL(request.url).origin, "https://otel.debug.co");
    assert.equal(request.headers.get("x-loglane-dataset"), "testnet");
    assert.equal(request.headers.get("x-loglane-token"), "lli_test-only");
    assert.equal(request.redirect, "manual");
    assert.doesNotMatch(await request.text(), new RegExp(sentinel));
  }

  fetchMock.mock.mockImplementation(() => Promise.resolve(new Response(null, { status: 503 })));
  tailWorker.tail(items, { LOGLANE_TESTNET_INGEST_TOKEN: "lli_test-only" }, ctx);
  await Promise.all(pending);
  assert.ok(warn.mock.calls.some(call => call.arguments[0]?.event === "loglane_export_failed"), "export failure emits a bounded warning");
});

test("framework failures, workflow notices, pipe teardown and duplicate errorInfo never open noise Issues", () => {
  const uncaught = {
    name: "Error",
    message: "Explorer pages require StellarProvider",
    stack: "Error: Explorer pages require StellarProvider\n    at z3 (worker.js:139220:26)",
    timestamp: at,
  };
  const items = [
    invocation("stellarchain-explorer", [
      { service: "explorer", event: "next_request_failed", route: "/", route_type: "action", level: "error", digest: "12345" },
      { service: "browser-telemetry", event: "browser_error", route: "/transactions", kind: "script_error", react_code: 185 },
      { message: ["workflow"], timestamp: at },
      { service: "browser-telemetry", event: "workflow_failed", route: "/contracts", workflow: "decompiler", stage: "processing" },
      { message: ["Error: failed to pipe response"], timestamp: at, errorInfo: [{ name: "Error", message: "failed to pipe response", stack: "Error: failed to pipe response\n    at th (worker.js:156440:19)" }] },
      { message: ["Error: Explorer pages require StellarProvider"], timestamp: at, errorInfo: [{ name: uncaught.name, message: uncaught.message, stack: uncaught.stack }] },
    ], "https://stellarchain.io/", {
      outcome: "exception",
      event: { request: { url: "https://stellarchain.io/", method: "POST" }, response: { status: 500 } },
      exceptions: [uncaught],
    }),
  ];
  const [mainnet] = tailPayloads(items, () => 0.5, now);
  const logs = allLogs(mainnet);
  const nextFailed = logs.filter(log => logValues(log).event === "next_request_failed");
  assert.equal(nextFailed.length, 1);
  assert.equal(nextFailed[0].severityText, "warn");
  assert.equal(logValues(nextFailed[0])["exception.message"], undefined);
  assert.equal(logValues(nextFailed[0])["exception.type"], undefined);
  assert.equal(logValues(nextFailed[0]).digest, "12345");

  const workflow = logs.filter(log => logValues(log).event === "workflow_failed");
  assert.equal(workflow.length, 1);
  assert.equal(workflow[0].severityText, "warn");
  assert.equal(logValues(workflow[0])["exception.message"], undefined);

  const reactOnly = logs.filter(log => logValues(log).event === "browser_error");
  assert.equal(reactOnly.length, 1);
  assert.equal(reactOnly[0].severityText, "warn", "digest/react_code-only reports are warn and do not become generic BrowserError issues");
  assert.equal(logValues(reactOnly[0])["exception.type"], undefined);

  assert.equal(logs.filter(log => log.body?.stringValue === "Error: failed to pipe response").length, 0, "failed to pipe response teardown noise is dropped");

  const invFailed = logs.filter(log => logValues(log).event === "worker_invocation_failed" && logValues(log)["exception.type"]);
  assert.equal(invFailed.length, 1);
  const rootCulpritLogs = logs.filter(log => logValues(log)["exception.message"] === "Explorer pages require StellarProvider");
  assert.equal(rootCulpritLogs.length, 1, "same uncaught error is reported once (worker_invocation_failed), not duplicated as console_exception");
  assert.equal(rootCulpritLogs[0], invFailed[0]);
});

test("page worker_request 4xx/5xx uses generic HTTP status messages while keeping error severity and attrs", () => {
  const item = invocation("stellarchain-explorer", [], "https://stellarchain.io/transactions", {
    event: { request: { url: "https://stellarchain.io/transactions", method: "POST", headers: { "cf-ray": ray } }, response: { status: 500 } },
  });
  const [mainnet] = tailPayloads([item], () => 0.5, now);
  const logs = groups(mainnet, "explorer").filter(log => logValues(log).event === "worker_request");
  assert.equal(logs.length, 1);
  assert.equal(logs[0].severityText, "error");
  assert.equal(logs[0].body?.stringValue, "HTTP 500");
  assert.equal(logValues(logs[0]).http_status, 500);
  assert.equal(logValues(logs[0]).method, "POST");
  assert.equal(logValues(logs[0])["exception.message"], undefined);
});

test("template routes, frames, LCP TTFB and live-feed reasons flow through tail safely", () => {
  const frames = "/_next/static/chunks/react.js:1:58611; /_next/static/chunks/row.js:4:120";
  const items = [
    invocation("stellarchain-explorer", [
      { service: "browser-telemetry", event: "browser_error", route: "/transactions/[id]", kind: "script_error", react_code: 418, frames },
      { service: "browser-telemetry", event: "browser_error", route: "/accounts/[id]", kind: "script_error", error_type: "NotFoundError", script: "https://stellarchain.io/_next/static/chunks/row.js", line: 4, column: 120, frames },
      { service: "browser-telemetry", event: "browser_error", route: `/transactions/${"a".repeat(64)}`, kind: "script_error", error_type: "TypeError" },
      { service: "browser-telemetry", event: "browser_error", route: "/transactions/[id]", kind: "script_error", error_type: "TypeError", frames: "https://evil.example/x.js:1:1" },
      { service: "browser-telemetry", event: "live_feed", route: "/ledgers/[id]", state: "snapshot_fallback", reason: "handshake_timeout", error_line: 0 },
      { service: "browser-telemetry", event: "poor_web_vital", route: "/transactions/[id]", metric: "LCP", value: 9000, ttfb_ms: 320, req_start_ms: 120, resp_wait_ms: 200 },
    ], "https://stellarchain.io/transactions"),
  ];
  const [mainnet] = tailPayloads(items, () => 0.5, now);
  const browser = groups(mainnet, "browser-telemetry");
  assert.equal(browser.length, 4, "raw ID route and invalid frames are dropped at the tail boundary");

  const h418 = browser.find(log => logValues(log).react_code === 418)!;
  assert.equal(h418.severityText, "warn");
  assert.equal(logValues(h418).route, "/transactions/[id]");
  assert.equal(logValues(h418).frames, frames);
  assert.equal(logValues(h418)["exception.type"], undefined);

  const dom = browser.find(log => logValues(log)["exception.type"] === "NotFoundError")!;
  assert.equal(dom.severityText, "error");
  assert.equal(logValues(dom).route, "/accounts/[id]");
  assert.equal(logValues(dom)["exception.stacktrace"],
    "at frame0 (https://stellarchain.io/_next/static/chunks/react.js:1:58611)\nat frame1 (https://stellarchain.io/_next/static/chunks/row.js:4:120)");
  assert.equal(logValues(dom).frames, frames);

  const feed = browser.find(log => logValues(log).event === "live_feed")!;
  assert.equal(feed.severityText, "warn");
  assert.equal(logValues(feed).reason, "handshake_timeout");
  assert.equal(logValues(feed).error_line, 0);
  assert.equal(logValues(feed).route, "/ledgers/[id]");

  const lcp = browser.find(log => logValues(log).event === "poor_web_vital")!;
  assert.equal(logValues(lcp).ttfb_ms, 320);
  assert.equal(logValues(lcp).req_start_ms, 120);
  assert.equal(logValues(lcp).resp_wait_ms, 200);
  assert.equal(logValues(lcp).route, "/transactions/[id]");
});
