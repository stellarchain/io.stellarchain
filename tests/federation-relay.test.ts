import assert from "node:assert/strict";
import { test } from "node:test";
import { createFederationRelay } from "../src/lib/federation-relay";

const PUBLIC = { origin: "https://pubnet.stellarchain.io", network: "pubnet" } as const;
const SANDBOX = { origin: "https://testnet.stellarchain.io", network: "testnet" } as const;
const ACCOUNT = "GDSRO6H2YM6MC6ZO7KORPJXSTUMBMT3E7MZ66CFVNMUAULFG6G2OP32I";
const ALIAS = "tips*stellarid.io";
const BODY = {
  definition_version: "federation-v1", network: "pubnet", outcome: "found", complete: true, reason: null,
  type: "name", query: ALIAS, name: "tips", source_domain: "stellarid.io", stellar_address: ALIAS, account_id: ACCOUNT,
  memo_type: "id", memo: "0018446744073709551615",
  reverse_check: { checked: true, status: "matched", reversed_name: "Tips*StellarID.IO" },
};
const request = (type = "name", q = ALIAS) => new Request("https://explorer.example/api/federation?" + new URLSearchParams({ type, q }));
const response = (body: unknown = BODY, status = 200) => Response.json(body, {
  status, headers: { "content-type": "application/hal+json; charset=utf-8", "cache-control": "public, max-age=2" },
});

test("federation reads exactly the chosen deployment, preserve memo spelling, and never lease a result", async () => {
  const urls: URL[] = [];
  const relay = createFederationRelay(PUBLIC, async (input, options) => {
    urls.push(new URL(String(input)));
    assert.equal(options?.method, "GET");
    assert.equal(options.cache, "no-store");
    assert.match(new Headers(options.headers).get("cache-control") ?? "", /\bno-cache\b/);
    assert.equal(options.redirect, "manual");
    const memo = urls.length === 1 ? BODY.memo : "00042";
    return response({ ...BODY, memo, federation_server: "https://stellarid.io/federation", _links: { self: { href: "upstream-only" } } });
  });
  for (const memo of [BODY.memo, "00042"]) {
    const result = await relay(request());
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.deepEqual(await result.json(), { ...BODY, memo });
  }
  assert.deepEqual(urls.map(url => [url.origin, url.pathname, [...url.searchParams]]), Array(2).fill([
    PUBLIC.origin, "/federation", [["type", "name"], ["q", ALIAS]],
  ]));
});

test("invalid directions, duplicate selectors, unsafe names, and overrides never reach Orion", async () => {
  let calls = 0;
  const relay = createFederationRelay(PUBLIC, async () => {
    calls++;
    return response();
  });
  for (const params of [
    "type=forward&q=tips%2Astellarid.io", "q=tips%2Astellarid.io", "type=id&q=bad",
    "type=name&type=id&q=tips%2Astellarid.io", "type=name&q=ali%00ce%2Astellarid.io",
    "type=name&q=alice%2Awallet.local", "type=id&q=" + ACCOUNT + "&domain=stellarid.io",
    "type=name&q=tips%2Astellarid.io&verify_reverse=false",
  ]) assert.equal((await relay(new Request("https://explorer.example/api/federation?" + params))).status, 400, params);
  assert.equal((await relay(new Request(request().url, { method: "HEAD" }))).status, 405);
  assert.equal((await relay(new Request(request().url, { headers: { accept: "text/event-stream" } }))).status, 400);
  assert.equal(calls, 0);
});

test("sandbox forward uses testnet evidence and reverse uses the requested public key without domain override", async () => {
  const calls: URL[] = [];
  const reverse = {
    definition_version: "federation-v1", network: "testnet", type: "id", outcome: "unsupported", complete: false,
    reason: "account_home_domain_unavailable", account_id: ACCOUNT,
  };
  const relay = createFederationRelay(SANDBOX, async input => {
    const url = new URL(String(input));
    calls.push(url);
    return url.searchParams.get("type") === "id" ? response(reverse, 501) : response({
      ...BODY, network: "testnet", memo: null, memo_type: null,
    });
  });
  assert.equal((await relay(request())).status, 200);
  const result = await relay(request("id", ACCOUNT));
  assert.equal(result.status, 501);
  assert.deepEqual(await result.json(), reverse);
  assert.deepEqual([...calls[1].searchParams], [["type", "id"], ["q", ACCOUNT]]);
  assert.ok(calls.every(url => url.origin === SANDBOX.origin));
});

test("source, scope, outcome, typed memo and reverse assertions must agree before any evidence is returned", async () => {
  for (const mutation of [
    { network: "testnet" }, { source_domain: "example.com" }, { query: "other*stellarid.io" },
    { stellar_address: "other*stellarid.io" }, { account_id: "G" + "A".repeat(55) },
    { memo: 42 }, { memo: "18446744073709551616" }, { memo_type: null },
    { memo_type: "hash", memo: "A".repeat(31) }, { memo_type: "text", memo: "🌟".repeat(8) },
    { reverse_check: { checked: true, status: "matched", reversed_name: "other*stellarid.io" } },
    { reverse_check: { checked: false, status: "skipped" } }, { complete: false },
  ]) {
    const result = await createFederationRelay(PUBLIC, async () => response({ ...BODY, ...mutation }))(request());
    assert.equal(result.status, 502, JSON.stringify(mutation));
    assert.deepEqual(Object.keys(await result.json()), ["detail"]);
  }
});

test("recognised failures stay distinct and do not return unadmitted names, keys or memos", async () => {
  const evidence = { definition_version: "federation-v1", type: "name", query: ALIAS, source_domain: "stellarid.io", network: "pubnet" };
  for (const [status, outcome, complete, reason] of [
    [404, "not_found", true, "federation_record_missing"],
    [422, "mismatch", false, "domain_or_account_mismatch"],
    [501, "unsupported", false, "federation_server_not_advertised"],
    [503, "temporarily_unavailable", false, "federation_upstream_unavailable"],
  ] as const) {
    const body = { ...evidence, outcome, complete, reason };
    const result = await createFederationRelay(PUBLIC, async () => response({
      ...body, memo: "non-evidence", returned_account_id: ACCOUNT, returned_stellar_address: "untrusted*example.com",
    }, status))(request());
    assert.equal(result.status, status);
    assert.deepEqual(await result.json(), body);
  }
  const reverse = {
    definition_version: "federation-v1", network: "pubnet", outcome: "found", complete: true, reason: null,
    type: "id", account_id: ACCOUNT, name: "tips", stellar_address: ALIAS, source_domain: "stellarid.io", verifiable: true,
  };
  const relay = createFederationRelay(PUBLIC, async () => response(reverse));
  assert.deepEqual(await (await relay(request("id", ACCOUNT))).json(), reverse);
  assert.equal((await createFederationRelay(PUBLIC, async () => response({ ...reverse, account_id: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" }))(request("id", ACCOUNT))).status, 502);
});

test("an oversized or ill-formed upstream body cannot become federation evidence", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...BODY, memo: "a#b", memo_type: "text" }));
  bytes[bytes.indexOf(35)] = 0xff;
  for (const body of [bytes, new TextEncoder().encode(JSON.stringify({ ...BODY, oversize: "x".repeat(32_768) }))]) {
    const relay = createFederationRelay(PUBLIC, async () => new Response(body, {
      headers: { "content-type": "application/hal+json" },
    }));
    assert.equal((await relay(request())).status, 502);
  }
});
