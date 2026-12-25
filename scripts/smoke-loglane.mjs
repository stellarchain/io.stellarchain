// Exercise the Wrangler bundle in workerd with synthetic Tail events and an in-process OTLP endpoint.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const wrangler = require.resolve("wrangler/package.json");
const { Miniflare, convertV4MiniflareOptions } = createRequire(wrangler)("miniflare");
const output = mkdtempSync(join(tmpdir(), "stellarchain-loglane-"));
let runtime;
try {
  execFileSync(process.execPath, [
    join(dirname(wrangler), require("wrangler/package.json").bin.wrangler),
    "deploy", "--dry-run", "--config", "wrangler.loglane-tail.jsonc", "--outdir", output,
  ], { env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  writeFileSync(join(output, "fixture.mjs"), `
    import worker from "./loglane-tail.js";
    export default {
      async fetch(request, env) {
        const tasks = [];
        const now = Date.now();
        const ray = "1a2b3c4d5e6f7080-LHR";
        worker.tail([{
          scriptName: "stellarchain-explorer-testnet", outcome: "ok", eventTimestamp: now - 25, cpuTime: 3, wallTime: 30,
          event: { request: { url: request.url, method: "GET", headers: { "cf-ray": ray } }, response: { status: 200 } },
          logs: [{ timestamp: now, message: [{
            event: "api_request", service: "explorer-api", route: "/api/orion", http_status: 200,
            outcome: "ok", method: "GET", duration_ms: 25, sample_rate: 0.01, sampled: true, cf_ray: ray,
          }] }],
        }, {
          scriptName: "stellarchain-explorer-testnet", outcome: "ok", eventTimestamp: now - 20, cpuTime: 2, wallTime: 20,
          event: { request: { url: request.url, method: "GET", headers: { "cf-ray": "abcdef1234567890-LHR" } }, response: { status: 503 } },
          logs: [{ timestamp: now - 5, message: [{
            event: "api_request", service: "explorer-api", route: "/api/orion", http_status: 503,
            outcome: "failed", method: "GET", duration_ms: 15, sample_rate: 1, sampled: false,
          }] }],
        }], env, { waitUntil: task => tasks.push(task) });
        await Promise.all(tasks);
        return new Response(null, { status: 204 });
      },
    };
  `);
  const captured = new Map();
  runtime = new Miniflare(convertV4MiniflareOptions({
    cf: false, compatibilityDate: "2026-11-27", modulesRoot: output,
    modules: [
      { type: "ESModule", path: join(output, "fixture.mjs") },
      { type: "ESModule", path: join(output, "loglane-tail.js") },
    ],
    bindings: { LOGLANE_TESTNET_INGEST_TOKEN: "lli_local-smoke-only" },
    outboundService: async request => {
      const url = new URL(request.url);
      assert.equal(url.origin, "https://otel.debug.co");
      assert.equal(request.headers.get("x-loglane-token"), "lli_local-smoke-only");
      assert.equal(request.headers.get("x-loglane-dataset"), "testnet");
      const body = await request.text();
      assert.doesNotMatch(body, /private-test-query/);
      captured.set(url.pathname, JSON.parse(body));
      return new Response(null, { status: 200 });
    },
  }));
  const response = await runtime.dispatchFetch("https://local.example/api/orion?q=private-test-query");
  assert.equal(response.status, 204);
  const logRecords = captured.get("/v1/logs").resourceLogs.flatMap(group => group.scopeLogs[0].logRecords);
  const span = captured.get("/v1/traces").resourceSpans[0].scopeSpans[0].spans[0];
  assert.equal(span.name, "GET /api/orion");
  const sampledLog = logRecords.find(log => log.traceId === span.traceId);
  const unsampledLog = logRecords.find(log => log.attributes.some(a => a.key === "http_status" && a.value.doubleValue === 503));
  assert.ok(sampledLog, "sampled request log links to its span traceId");
  assert.ok(unsampledLog, "unsampled 503 log is still delivered");
  assert.equal(unsampledLog.traceId, undefined, "unsampled log carries no dangling traceId");
  const unsampledAttrs = Object.fromEntries(unsampledLog.attributes.map(a => [a.key, a.value.stringValue ?? a.value.doubleValue]));
  assert.equal(unsampledAttrs.requestId, "abcdef1234567890-LHR");
  assert.equal(unsampledLog.body.stringValue, "HTTP 503");
  console.log("ok   Loglane Tail bundle exported unbiased spans, requestId-linked logs and filtered OTLP signals in workerd");
} finally {
  await runtime?.dispose();
  rmSync(output, { recursive: true, force: true });
}
