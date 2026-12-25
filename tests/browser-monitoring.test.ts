import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { isMonitoringPage, monitoringPage } from "../src/lib/browser-monitoring-location";
import { appErrorDetails, parseMonitoringFrames, readFailureAttributes, webVitalSignal } from "../src/lib/browser-monitoring-policy";
import { startupBrowserMonitoringScript } from "../src/lib/startup-browser-monitoring";

test("monitoring sends approved Mainnet route templates without raw record IDs", () => {
  assert.equal(monitoringPage("https://stellarchain.io/"), "https://stellarchain.io/");
  assert.equal(monitoringPage("https://stellarchain.io/accounts"), "https://stellarchain.io/accounts");
  assert.equal(monitoringPage("https://stellarchain.io/accounts/GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF?cursor=123#details"),
    "https://stellarchain.io/accounts/[id]");
  assert.equal(monitoringPage("https://stellarchain.io/transactions/ef8b5d81607b1cb320055caba4c2bb6310a8abaecb025128ec2fc0439f5f0f96"),
    "https://stellarchain.io/transactions/[id]");
  assert.equal(monitoringPage("https://stellarchain.io/accounts/private-id?cursor=123#details"), undefined);
  assert.equal(isMonitoringPage("https://stellarchain.io/transactions/[id]"), true);
  assert.equal(isMonitoringPage("https://stellarchain.io/transactions/ef8b5d81607b1cb320055caba4c2bb6310a8abaecb025128ec2fc0439f5f0f96"), false);
  assert.equal(isMonitoringPage("https://stellarchain.io.evil.test/transactions"), false);
  for (const href of ["https://stellarchain.io/tools/xdr", "https://stellarchain.io/watchlist",
    "https://stellarchain.io/search?q=private", "https://stellarchain.io/unrecognized-id",
    "https://stellarchain.io.example/accounts", "http://localhost:3000/accounts", "invalid"]) {
    assert.equal(monitoringPage(href), undefined, href);
  }
});

test("Orion failure attributes omit account IDs, query strings and provider text", () => {
  assert.deepEqual(readFailureAttributes("/accounts/private-id/operations?cursor=123", "rate_limited", {
    status: 429, duration: 1.9, ray: "0123456789abcdef-LHR", relayFailure: "rate_limit",
  }), {
    resource: "accounts", outcome: "rate_limited", http_status: "429", duration_ms: "2", cf_ray: "0123456789abcdef-LHR",
    relay_failure: "rate_limit",
  });
  assert.deepEqual(readFailureAttributes("https://stellarchain.io/api/orion/ledgers", "timeout", {
    ray: "rejected private value", relayFailure: "untrusted relay header value",
  }), { resource: "ledgers", outcome: "timeout" });
  assert.deepEqual(readFailureAttributes("/api/orion/ledgers", "http_error", {
    status: 503, relayFailure: "upstream_http, transport",
  }), { resource: "ledgers", outcome: "http_error", http_status: "503" });
  assert.deepEqual(readFailureAttributes("/api/orion/ledgers", "http_error", { status: 502 }), {
    resource: "ledgers", outcome: "http_error", http_status: "502",
  });
  assert.equal(readFailureAttributes("https://other.example/ledgers", "timeout"), undefined);
  assert.equal(readFailureAttributes("/unrecognized-id/private", "invalid_payload"), undefined);
  assert.deepEqual(readFailureAttributes("/prices/cex/latest", "timeout"), { resource: "cex", outcome: "timeout" });
  assert.deepEqual(readFailureAttributes("/api/orion/prices/cex/candles", "invalid_payload"), { resource: "cex", outcome: "invalid_payload" });
  assert.equal(readFailureAttributes("/prices/cex/private-value", "timeout"), undefined);
});

test("Core Web Vitals keep all outliers and include healthy values only in the sampled cohort", () => {
  assert.deepEqual(webVitalSignal("LCP", 4000.25), { name: "poor_web_vital", metric: "LCP", value: 4001, sampleKey: undefined });
  assert.deepEqual(webVitalSignal("INP", 812, "local"), { name: "poor_web_vital", metric: "INP", value: 812, sampleKey: "local" });
  assert.deepEqual(webVitalSignal("CLS", 0.2511), { name: "poor_web_vital", metric: "CLS", value: 252, sampleKey: undefined });
  assert.deepEqual(webVitalSignal("CLS", 0, "local"), { name: "web_vital_sample", metric: "CLS", value: 0, sampleKey: "local" });
  assert.deepEqual(webVitalSignal("LCP", 8000, undefined, { ttfb_ms: 312.4 }), { name: "poor_web_vital", metric: "LCP", value: 8000, sampleKey: undefined, ttfb_ms: 312 });
  assert.deepEqual(webVitalSignal("LCP", 1200, "k", { ttfb_ms: 100 }), { name: "web_vital_sample", metric: "LCP", value: 1200, sampleKey: "k", ttfb_ms: 100 });
  assert.deepEqual(
    webVitalSignal("LCP", 9000, undefined, { ttfb_ms: 5000, req_start_ms: 1200, resp_wait_ms: 3800 }),
    { name: "poor_web_vital", metric: "LCP", value: 9000, sampleKey: undefined, ttfb_ms: 5000, req_start_ms: 1200, resp_wait_ms: 3800 },
  );
  assert.deepEqual(
    webVitalSignal("LCP", 9000, undefined, { ttfb_ms: 5000, req_start_ms: 6000, resp_wait_ms: 2000 }),
    { name: "poor_web_vital", metric: "LCP", value: 9000, sampleKey: undefined, ttfb_ms: 5000, resp_wait_ms: 2000 },
    "inconsistent phase above ttfb dropped individually while ttfb kept",
  );
  assert.equal(webVitalSignal("LCP", 8000, undefined, { ttfb_ms: 9000 })?.ttfb_ms, undefined, "TTFB cannot exceed LCP");
  assert.equal(webVitalSignal("LCP", 8000, undefined, { ttfb_ms: -1 })?.ttfb_ms, undefined, "negative TTFB dropped");
  assert.equal(webVitalSignal("INP", 800, "k", { ttfb_ms: 300 })?.ttfb_ms, undefined, "TTFB only recorded on LCP");
  for (const [metric, value] of [["LCP", 4000], ["INP", 500], ["CLS", 0.25], ["FCP", 12_000],
    ["TTFB", 10_000], ["CLS", NaN], ["constructor", 12_000], ["INP", Infinity]] as const) {
    assert.equal(webVitalSignal(metric, value), undefined);
  }
  for (const [metric, value] of [["FCP", 100], ["INP", Infinity], ["CLS", -0.00001], ["LCP", 1_000_001]] as const)
    assert.equal(webVitalSignal(metric, value, "local"), undefined);
});

test("error diagnostics use approved types and bounded safe app frames without message, URL state or stack", () => {
  const error = new TypeError("private account and application state");
  error.stack = "TypeError: private\n    at extension (https://other.example/secret.js:3:4)\n"
    + "    at load (https://stellarchain.io/_next/static/chunks/a5de370fed.js?secret=1:19:12)";
  assert.deepEqual(appErrorDetails(error), {
    error_type: "TypeError", script: "https://stellarchain.io/_next/static/chunks/a5de370fed.js", line: 19, column: 12,
    frames: "/_next/static/chunks/a5de370fed.js:19:12",
  });
  const react = new Error("Minified React error #418; visit https://react.dev/errors/418?args[]=private");
  assert.equal(appErrorDetails(react).react_code, 418);
  assert.equal(appErrorDetails(Object.assign(react, { digest: "1234" })).digest, "1234");
  assert.equal(appErrorDetails(Object.assign(react, { digest: "private value" })).digest, undefined);
  const custom = new Error("private");
  custom.name = "private account";
  assert.deepEqual(appErrorDetails(custom), {});
  assert.deepEqual(appErrorDetails({ name: "TypeError", message: "private" }), {});

  const multi = new Error("hydration");
  multi.stack = "Error\n    at r1 (https://stellarchain.io/_next/static/chunks/reactdom.js:1:58611)\n"
    + "    at AppRow (https://stellarchain.io/_next/static/chunks/rowA.js:4:120)\n"
    + "    at Board (https://stellarchain.io/_next/static/chunks/boardB.js:9:40)";
  assert.deepEqual(appErrorDetails(multi), {
    script: "https://stellarchain.io/_next/static/chunks/reactdom.js", line: 1, column: 58611,
    frames: "/_next/static/chunks/reactdom.js:1:58611; /_next/static/chunks/rowA.js:4:120; /_next/static/chunks/boardB.js:9:40",
  });

  const dom = new Error("private node text"); dom.name = "NotFoundError";
  assert.equal(appErrorDetails(dom).error_type, "NotFoundError");
  const abort = new Error("aborted"); abort.name = "AbortError";
  assert.equal(appErrorDetails(abort).error_type, undefined, "benign aborts stay out of error_type");

  assert.deepEqual(parseMonitoringFrames("/_next/static/chunks/a.js:1:2; /_next/static/chunks/b.js:3:4"), [
    { path: "/_next/static/chunks/a.js", line: 1, column: 2 },
    { path: "/_next/static/chunks/b.js", line: 3, column: 4 },
  ]);
  assert.equal(parseMonitoringFrames("https://evil.example/a.js:1:2"), undefined);
  assert.equal(parseMonitoringFrames("/_next/static/chunks/a.js:1:2\nfake"), undefined);
  assert.equal(parseMonitoringFrames("/_next/static/chunks/a.js:1000001:2"), undefined);
});

test("pre-hydration capture buffers a bounded set of events only on the production origin", () => {
  function bootstrap(origin: string) {
    const listeners = new Map<string, (event: object) => void>();
    const window = {
      addEventListener: (type: string, capture: (event: object) => void) => listeners.set(type, capture),
      __stellarConnectBrowserMonitor: undefined as undefined | ((handler: (event: object) => void) => void),
    };
    class ErrorEvent {}
    const location = { origin, pathname: "/accounts" };
    runInNewContext(startupBrowserMonitoringScript, { window, location, ErrorEvent });
    return { listeners, window, ErrorEvent, location };
  }
  assert.equal(bootstrap("https://testnet.stellarchain.io").listeners.size, 0);
  const { listeners, window, ErrorEvent, location } = bootstrap("https://stellarchain.io");
  const capture = listeners.get("error");
  assert.ok(capture);
  for (let index = 0; index < 10; index++) capture(new ErrorEvent());
  const reported: object[] = [];
  window.__stellarConnectBrowserMonitor?.(event => reported.push(event));
  assert.equal(window.__stellarConnectBrowserMonitor, undefined);
  assert.equal(reported.length, 8);
  capture(new ErrorEvent());
  assert.equal(reported.length, 9);
  location.pathname = "/tools";
  capture(new ErrorEvent());
  assert.equal(reported.length, 9);
});
