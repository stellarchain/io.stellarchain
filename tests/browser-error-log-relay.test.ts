import assert from "node:assert/strict";
import test from "node:test";
import { createBrowserErrorLogRelay } from "../src/lib/browser-error-log-relay";
import { readBrowserObservationFields } from "../src/lib/browser-observation";

const endpoint = "https://stellarchain.io/api/telemetry/browser";
const ip = "203.0.113.50";
const logs = {
  GRAFANA_LOGS_URL: "https://logs-prod-012.grafana.net/loki/api/v1/push",
  GRAFANA_LOGS_USER: "123456",
  GRAFANA_LOGS_TOKEN: "fixture-write-token",
};
const browserError = {
  name: "browser_error", page: "https://stellarchain.io/accounts", kind: "chunk_load_failed",
  script: "https://stellarchain.io/_next/static/chunks/runtime-123.js", line: 12, column: 67,
};
const issueReport = (reports: unknown[] = [browserError], headers: HeadersInit = {}, url = endpoint) => {
  const merged = new Headers({
    origin: "https://stellarchain.io", "sec-fetch-site": "same-origin", "content-type": "application/json", "cf-connecting-ip": ip,
  });
  new Headers(headers).forEach((value, name) => merged.set(name, value));
  return new Request(url, { method: "POST", headers: merged, body: JSON.stringify({ reports }) });
};

test("the receiver pushes approved error fields without client identity or request metadata", async () => {
  const orion = {
    name: "orion_read_failed", page: "https://stellarchain.io/accounts", resource: "accounts", outcome: "http_error",
    http_status: "502", duration_ms: "58", cf_ray: "0123456789abcdef-LHR", relay_failure: "upstream_http",
  };
  const live = {
    name: "live_feed", page: "https://stellarchain.io/ledgers", state: "stalled", duration_ms: "14000",
  };
  const attempt = { name: "script_load_attempt_failed", page: browserError.page, script: browserError.script };
  const ux = { name: "query_impact", page: browserError.page, resource: "accounts", state: "stale", http_status: "503", duration_ms: "52" };
  const performance = { name: "poor_web_vital", page: browserError.page, metric: "INP", value: 510 };
  const workflow = { name: "workflow_failed", page: "https://stellarchain.io/contracts", workflow: "decompiler", stage: "timeout", duration_ms: "45001" };
  const richError = { ...browserError, kind: "script_error", error_type: "TypeError", react_code: 418 };
  const reports = [browserError, orion, live, attempt, ux, performance, workflow, richError];
  let calls = 0;
  const relay = createBrowserErrorLogRelay({ now: () => 1796550000000, fetcher: async (url, options) => {
    calls++;
    assert.equal(String(url), logs.GRAFANA_LOGS_URL);
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "manual");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("content-type"), "application/json");
    assert.equal(headers.get("authorization"), `Basic ${btoa("123456:fixture-write-token")}`);
    const body = JSON.parse(String(options?.body));
    assert.equal(body.streams.length, 1);
    assert.deepEqual(body.streams[0].stream, { app: "stellarchain-explorer", environment: "production", source: "browser" });
    assert.deepEqual(body.streams[0].values.map(([time, line]: [string, string]) => [time, JSON.parse(line)]),
      reports.map(report => ["1796550000000000000", report]));
    return new Response(null, { status: 204 });
  } });
  const response = await relay(issueReport(reports, { cookie: "fixture=private", "user-agent": "fixture-agent" }), {
    config: logs, permit: async key => {
      assert.equal(key, ip);
      return true;
    },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "");
  assert.equal(calls, 1);
});

test("the receiver rejects foreign origins, invalid peer addresses and missing rate limits", async () => {
  let calls = 0;
  const relay = createBrowserErrorLogRelay({ fetcher: async () => {
    calls++;
    return new Response(null, { status: 204 });
  } });
  const runtime = { config: logs, permit: async () => true };
  for (const request of [
    issueReport([browserError], { origin: "https://other.example" }),
    issueReport([browserError], { "sec-fetch-site": "same-site" }),
    issueReport([browserError], {}, "https://preview.example/api/telemetry/browser"),
    issueReport([browserError], { "cf-connecting-ip": "203.0.113.50, 192.0.2.1" }),
  ]) assert.equal((await relay(request, runtime)).status, 403);
  assert.equal((await relay(issueReport(), { config: logs })).status, 503);
  assert.equal((await relay(issueReport(), { config: logs, permit: async () => false })).status, 429);
  assert.equal(calls, 0);
});

test("the receiver rejects identifying attributes, unapproved values and oversized bodies", async () => {
  let calls = 0;
  const relay = createBrowserErrorLogRelay({ fetcher: async () => {
    calls++;
    return new Response(null, { status: 204 });
  } });
  const runtime = { config: logs, permit: async () => true };
  for (const report of [
    { ...browserError, page: "https://stellarchain.io/accounts/GPRIVATE" },
    { ...browserError, page: "https://stellarchain.io/tools/" },
    { ...browserError, script: `${browserError.script}?private=1` },
    { ...browserError, message: "private error text" },
    { ...browserError, session_id: "private visitor identifier" },
    { name: "live_feed", page: browserError.page, state: "first_ledger" },
    { name: "orion_read_failed", page: browserError.page, resource: "accounts/GPRIVATE", outcome: "http_error" },
    { name: "orion_read_failed", page: browserError.page, resource: "accounts", outcome: "arbitrary" },
    { name: "orion_read_failed", page: browserError.page, resource: "accounts", outcome: "http_error", relay_failure: "private provider text" },
    { name: "query_impact", page: browserError.page, resource: "accounts", state: "stale", error: "private" },
    { name: "query_impact", page: browserError.page, resource: "accounts", state: "slow", duration_ms: "100" },
    { name: "poor_web_vital", page: browserError.page, metric: "INP", value: 510, navigationId: "private" },
    { name: "poor_web_vital", page: browserError.page, metric: "CLS", value: 250 },
    { name: "poor_web_vital", page: browserError.page, metric: "FCP", value: 8000 },
    { name: "workflow_failed", page: browserError.page, workflow: "decompiler", stage: "download" },
    { name: "workflow_failed", page: browserError.page, workflow: "constructor", stage: "read" },
    { name: "workflow_failed", page: browserError.page, workflow: "evidence_download", stage: "build", filename: "private" },
    { ...browserError, error_type: "arbitrary private name" },
    { ...browserError, error_type: "AbortError" },
    { ...browserError, page: "https://stellarchain.io/transactions/ef8b5d81607b1cb320055caba4c2bb6310a8abaecb025128ec2fc0439f5f0f96" },
    { ...browserError, frames: "https://evil.example/a.js:1:2" },
    { ...browserError, frames: "/_next/static/chunks/a.js:1:2\nforged" },
    { ...browserError, frames: "/_next/static/chunks/a.js:1000001:2" },
    { name: "live_feed", page: browserError.page, state: "stalled", reason: "custom private reason" },
    { name: "poor_web_vital", page: browserError.page, metric: "LCP", value: 8000, ttfb_ms: "250" },
    { name: "poor_web_vital", page: browserError.page, metric: "LCP", value: 8000, ttfb_ms: -1 },
    { name: "poor_web_vital", page: browserError.page, metric: "LCP", value: 8000, ttfb_ms: 500, req_start_ms: "100" },
    { name: "poor_web_vital", page: browserError.page, metric: "LCP", value: 8000, ttfb_ms: 500, resp_wait_ms: -1 },
    { name: "live_feed", page: browserError.page, state: "snapshot_fallback", reason: "worker_error", error_line: 100001 },
    { name: "live_feed", page: browserError.page, state: "snapshot_fallback", reason: "worker_error", error_line: -1 },
  ]) assert.equal((await relay(issueReport([report]), runtime)).status, 400);
  assert.equal((await relay(issueReport(Array(17).fill(browserError)), runtime)).status, 400);
  assert.equal((await relay(issueReport([browserError], { "content-type": "text/plain" }), runtime)).status, 415);
  assert.equal((await relay(issueReport([browserError], { "content-length": "8193" }), runtime)).status, 413);
  assert.equal((await relay(issueReport([{ ...browserError, kind: "x".repeat(8192) }]), runtime)).status, 413);
  assert.equal(calls, 0);
});

test("delivery failures are observable independently of Grafana with typed reasons only", async () => {
  const failures: unknown[] = [];
  const relay = createBrowserErrorLogRelay({ fetcher: async () => new Response("do not log", { status: 401 }) });
  const runtime = { permit: async () => true, onDeliveryFailure: (value: unknown) => failures.push(value) };
  assert.equal((await relay(issueReport(), { ...runtime, config: {} })).status, 503);
  assert.equal((await relay(issueReport(), { ...runtime, config: logs })).status, 502);
  assert.equal((await relay(issueReport(), { ...runtime, config: logs })).status, 502);
  assert.equal((await relay(issueReport(), { ...runtime, config: logs, permit: async () => false })).status, 429);
  assert.equal((await relay(issueReport([{}]), { ...runtime, config: logs })).status, 400);
  assert.deepEqual(failures, [
    { reason: "configuration" },
    { reason: "upstream_http", http_status: 401 },
  ]);
});

test("Worker observations accept only the narrow projection, even when Grafana is absent or down", async () => {
  const observed: unknown[] = [];
  const release = "88a45a9000a3";
  const workerVersion = "35e82495-0180-4dd0-8b58-64d665005a49";
  const relay = createBrowserErrorLogRelay({ fetcher: async () => new Response("private provider error", { status: 502 }) });
  const runtime = { permit: async () => true, onObservation: (value: unknown) => observed.push(value), workerVersion };
  const read = {
    name: "orion_read_failed", page: browserError.page, resource: "accounts", outcome: "timeout",
    duration_ms: "100", cf_ray: "0123456789abcdef-LHR",
  };
  const headers = issueReport([read], { "user-agent": "private", cookie: "private", referer: "https://stellarchain.io/accounts/private" }).headers;
  const request = () => new Request(endpoint, { method: "POST", headers, body: JSON.stringify({ reports: [browserError, read], release }) });
  assert.equal((await relay(request(), { ...runtime, config: {} })).status, 204);
  assert.equal((await relay(request(), { ...runtime, config: logs })).status, 502);
  assert.equal((await relay(issueReport([browserError], { origin: "https://other.example" }), { ...runtime, config: {} })).status, 403);
  assert.equal((await relay(issueReport(), { ...runtime, config: {}, permit: async () => false })).status, 429);
  assert.equal((await relay(issueReport([{ ...browserError, path: "/private" }]), { ...runtime, config: {} })).status, 400);
  const base = { service: "browser-telemetry", route: "/accounts", release, worker_version: workerVersion };
  const events = [
    { ...base, event: "browser_error", kind: "chunk_load_failed", script: browserError.script, line: 12, column: 67 },
    { ...base, event: "orion_read_failed", resource: "accounts", outcome: "timeout", duration_ms: "100" },
  ];
  assert.deepEqual(observed, [...events, ...events]);
});

test("private vitals sampling excludes opt-outs and forwards only legacy outliers to Grafana", async () => {
  const observed: unknown[] = [];
  const stored: unknown[] = [];
  const sample = { name: "web_vital_sample", page: browserError.page, metric: "CLS", value: 0, sampled: true };
  const outlier = { name: "poor_web_vital", page: browserError.page, metric: "LCP", value: 4001 };
  const relay = createBrowserErrorLogRelay({ fetcher: async (_url, options) => {
    const values = JSON.parse(String(options?.body)).streams[0].values;
    stored.push(...values.map(([, entry]: [string, string]) => JSON.parse(entry)));
    return new Response(null, { status: 204 });
  } });
  const runtime = { config: logs, permit: async () => true, onObservation: (value: unknown) => observed.push(value) };
  assert.equal((await relay(issueReport([sample, { ...outlier, sampled: true }]), runtime)).status, 204);
  for (const optOut of [{ dnt: "1" }, { "sec-gpc": "1" }] as HeadersInit[]) {
    assert.equal((await relay(issueReport([sample, { ...outlier, sampled: true }], optOut), runtime)).status, 204);
    assert.equal((await relay(issueReport([sample], optOut), runtime)).status, 204);
  }
  for (const report of [{ ...sample, value: 251 }, { ...sample, value: -1 }, { ...sample, sampled: false },
    { ...sample, sampleKey: "private" }, { ...sample, navigationId: "private" }]) {
    assert.equal((await relay(issueReport([report]), runtime)).status, 400);
  }
  const base = { service: "browser-telemetry", route: "/accounts" };
  const poor = { ...base, event: "poor_web_vital", metric: "LCP", value: 4001 };
  assert.deepEqual(observed, [
    { ...base, event: "web_vital_sample", metric: "CLS", value: 0, sampled: true },
    { ...poor, sampled: true }, poor, poor,
  ]);
  assert.deepEqual(stored, [outlier, outlier, outlier]);
});

test("the tail observation validator strips extraneous attributes and refuses invalid events", () => {
  assert.deepEqual(readBrowserObservationFields("browser_error", { ...browserError, message: "private" }),
    { kind: "chunk_load_failed", script: browserError.script, line: 12, column: 67 });
  assert.deepEqual(readBrowserObservationFields("script_load_attempt_failed", browserError), { script: browserError.script });
  assert.deepEqual(readBrowserObservationFields("script_load_attempt_failed", {}), {});
  assert.equal(readBrowserObservationFields("script_load_attempt_failed", { script: `${browserError.script}?private=1` }), undefined);
  assert.equal(readBrowserObservationFields("script_load_attempt_failed", { script: "https://evil.example/_next/static/a.js" }), undefined);
  assert.deepEqual(readBrowserObservationFields("stylesheet_load_failed", { stylesheet: "https://stellarchain.io/_next/static/css/app-abc123.css" }),
    { stylesheet: "https://stellarchain.io/_next/static/css/app-abc123.css" });
  assert.equal(readBrowserObservationFields("browser_error", { ...browserError, kind: "invalid" }), undefined);
  assert.equal(readBrowserObservationFields("web_vital_sample", { metric: "CLS", value: 1 }), undefined);
  assert.equal(readBrowserObservationFields("constructor", {}), undefined);
});

test("release metadata stays in the JSON event and is optional for old clients", async () => {
  const workerVersion = "35e82495-0180-4dd0-8b58-64d665005a49";
  const release = "88a45a9000a3";
  let received;
  const relay = createBrowserErrorLogRelay({ fetcher: async (_url, options) => {
    received = JSON.parse(String(options?.body)).streams[0];
    return new Response(null, { status: 204 });
  } });
  const headers = new Headers(issueReport().headers);
  const req = new Request(endpoint, { method: "POST", headers, body: JSON.stringify({ reports: [browserError], release }) });
  assert.equal((await relay(req, { config: logs, permit: async () => true, workerVersion })).status, 204);
  assert.ok(received);
  const data = received as { values: [string, string][]; stream: Record<string, string> };
  assert.deepEqual(JSON.parse(data.values[0][1]), { ...browserError, release, worker_version: workerVersion });
  assert.deepEqual(Object.keys(data.stream).sort(), ["app", "environment", "source"]);
});

test("the receiver refuses unsafe destinations and hides upstream failures", async () => {
  let calls = 0;
  const relay = createBrowserErrorLogRelay({ fetcher: async () => {
    calls++;
    return new Response("private upstream details", { status: 302, headers: { location: "https://example.org/" } });
  } });
  const runtime = { permit: async () => true };
  for (const url of [
    "http://logs-prod-012.grafana.net/loki/api/v1/push",
    "https://logs-prod-012.grafana.net.other.example/loki/api/v1/push",
    "https://logs-prod-012.grafana.net/loki/api/v1/push?alternate=tenant",
    "https://logs-prod-012.grafana.net:444/loki/api/v1/push",
  ]) assert.equal((await relay(issueReport(), { ...runtime, config: { ...logs, GRAFANA_LOGS_URL: url } })).status, 503);
  assert.equal((await relay(issueReport(), { ...runtime, config: { ...logs, GRAFANA_LOGS_TOKEN: "" } })).status, 503);
  assert.equal(calls, 0);
  const response = await relay(issueReport(), { ...runtime, config: logs });
  assert.equal(calls, 1);
  assert.equal(response.status, 502);
  assert.equal(await response.text(), "");
});

test("relay accepts template pages, stack frames, LCP TTFB and fallback reasons and forwards bounded fields", async () => {
  const observations: Array<Record<string, unknown>> = [];
  const templatePage = "https://stellarchain.io/transactions/[id]";
  const reports = [
    {
      name: "browser_error", page: templatePage, kind: "script_error", error_type: "NotFoundError",
      script: "https://stellarchain.io/_next/static/chunks/app.js", line: 1, column: 129127,
      frames: "/_next/static/chunks/react.js:1:58611; /_next/static/chunks/app.js:1:129127",
    },
    { name: "poor_web_vital", page: templatePage, metric: "LCP", value: 9000, ttfb_ms: 250, req_start_ms: 120, resp_wait_ms: 130 },
    { name: "live_feed", page: templatePage, state: "snapshot_fallback", reason: "worker_message_error", error_line: 0 },
  ];
  const relay = createBrowserErrorLogRelay();
  const response = await relay(issueReport(reports), {
    config: {}, permit: async () => true, workerVersion: "317812dd-89b9-4edf-b63f-4fd9b4f58956",
    onObservation: observation => { observations.push(observation as unknown as Record<string, unknown>); },
  });
  assert.equal(response.status, 204);
  assert.equal(observations.length, 3);
  assert.equal(observations[0].route, "/transactions/[id]");
  assert.equal(observations[0].frames, reports[0].frames);
  assert.equal(observations[0].error_type, "NotFoundError");
  assert.equal(observations[1].ttfb_ms, 250);
  assert.equal(observations[1].req_start_ms, 120);
  assert.equal(observations[1].resp_wait_ms, 130);
  assert.equal(observations[2].reason, "worker_message_error");
  assert.equal(observations[2].error_line, 0);
});

test("maximum-size reports fit a 6-report browser batch under the 8 KiB relay byte limit", async () => {
  const longSegment = "a".repeat(330);
  const script = `https://stellarchain.io/_next/static/chunks/${longSegment}.js`;
  const shortPath = `/_next/static/chunks/${"a".repeat(118)}.js`;
  const frameText = `${shortPath}:999999:999999; ${shortPath}:999999:999999`;
  assert.ok(frameText.length <= 384);
  assert.ok(script.length <= 384 && script.length > 360);
  const maxReports = [
    {
      name: "browser_error", page: "https://stellarchain.io/claimable-balances/[id]", kind: "script_error",
      error_type: "QuotaExceededError", react_code: 418, digest: "9999999999", script,
      line: 999999, column: 999999, frames: frameText,
    },
    { name: "live_feed", page: "https://stellarchain.io/claimable-balances/[id]", state: "initial_snapshot_recovered", duration_ms: "999999999999999", reason: "handshake_timeout" },
    { name: "poor_web_vital", page: "https://stellarchain.io/claimable-balances/[id]", metric: "LCP", value: 1000000, sampled: true, ttfb_ms: 1000000 },
  ];
  for (const r of maxReports) {
    const wire = JSON.stringify({ reports: Array(6).fill(r) });
    assert.ok(Buffer.byteLength(wire) <= 8192, `batch bytes ${Buffer.byteLength(wire)} must stay <= 8192`);
  }
  // The batch schema itself must accept the 6-report maximum-size mix.
  const { browserObservationBatch } = await import("../src/lib/browser-observation");
  for (const r of maxReports) assert.equal(browserObservationBatch.safeParse({ reports: Array(6).fill(r) }).success, true, JSON.stringify(r));
});
