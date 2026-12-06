import assert from "node:assert/strict";
import test from "node:test";
import { createBrowserErrorLogRelay } from "../src/lib/browser-error-log-relay";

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
  const reports = [browserError, orion, live, attempt];
  let calls = 0;
  const relay = createBrowserErrorLogRelay({ now: () => 1796550000000, fetcher: async (url, options) => {
    calls++;
    assert.equal(String(url), logs.GRAFANA_LOGS_URL);
    assert.equal(options?.method, "POST");
    assert.equal(options?.redirect, "manual");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("content-type"), "application/json");
    assert.equal(headers.get("authorization"), `Basic ${btoa("123456:fixture-write-token")}`);
    assert.deepEqual(JSON.parse(String(options?.body)), { streams: [{
      stream: { app: "stellarchain-explorer", environment: "production", source: "browser" },
      values: reports.map(report => ["1796550000000000000", JSON.stringify(report)]),
    }] });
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
  ]) assert.equal((await relay(issueReport([report]), runtime)).status, 400);
  assert.equal((await relay(issueReport(Array(17).fill(browserError)), runtime)).status, 400);
  assert.equal((await relay(issueReport([browserError], { "content-type": "text/plain" }), runtime)).status, 415);
  assert.equal((await relay(issueReport([browserError], { "content-length": "8193" }), runtime)).status, 413);
  assert.equal((await relay(issueReport([{ ...browserError, kind: "x".repeat(8192) }]), runtime)).status, 413);
  assert.equal(calls, 0);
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
