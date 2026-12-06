import assert from "node:assert/strict";
import test from "node:test";
import { monitoringPage, readFailureAttributes } from "../src/lib/browser-monitoring-policy";

test("monitoring sends only approved Mainnet route names", () => {
  assert.equal(monitoringPage("https://stellarchain.io/"), "https://stellarchain.io/");
  assert.equal(monitoringPage("https://stellarchain.io/accounts/private-id?cursor=123#details"), "https://stellarchain.io/accounts");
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
});
