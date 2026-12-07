import { test } from "node:test";
import assert from "node:assert/strict";
import { createAlertsRelay } from "../src/lib/alerts-relay";

const ACCOUNT = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const ENV_CONFIGURED = {
  ORION_ALERTS_ORIGIN: "https://alerts.example.test",
  ORION_ALERTS_TOKEN: "secret-bearer-token",
  ORION_ALERTS_COOKIE_SECRET: "cookie-hmac-secret-value",
};

test("/status reports configured and live channel capabilities, and handles unconfigured/unreachable gracefully", async () => {
  const unconfigured = createAlertsRelay({
    readEnv: () => ({ ORION_ALERTS_ORIGIN: "https://alerts.example.test" }),
    fetcher: (async () => Response.json({ status: "ok", channels: { webhook: true, email: false } })) as typeof fetch,
  });
  const s1 = await (await unconfigured(new Request("http://local/api/alerts/status"))).json();
  assert.deepEqual(s1, { configured: false, reachable: true, status: "ok", channels: { webhook: true, email: false } });

  const down = createAlertsRelay({
    readEnv: () => ENV_CONFIGURED,
    fetcher: (async () => { throw new Error("network down"); }) as typeof fetch,
  });
  const s2 = await (await down(new Request("http://local/api/alerts/status"))).json();
  assert.deepEqual(s2, { configured: true, reachable: false, status: "unreachable", channels: { webhook: false, email: false } });
});

test("POST /rules mints a signed cookie, forwards Bearer + X-Orion-User-ID, and subsequent requests require valid cookie", async () => {
  const calls: Array<{ url: string; method: string; headers: Headers; body: string }> = [];
  const relay = createAlertsRelay({
    readEnv: () => ENV_CONFIGURED,
    fetcher: (async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === "string" ? init.body : "";
      calls.push({ url: String(input), method: init?.method ?? "GET", headers, body });
      if (String(input).endsWith("/v1/rules") && init?.method === "POST") {
        return Response.json({ rule: { id: "rule_1", name: "Watch USDC", entities: [ACCOUNT], kinds: ["account_balance_changed"], channel: "webhook", destination: "https://hooks.example.com/sc", enabled: true } }, { status: 201 });
      }
      if (String(input).endsWith("/v1/rules") && init?.method === "GET") {
        return Response.json({ rules: [{ id: "rule_1", name: "Watch USDC", entities: [ACCOUNT], kinds: [], channel: "webhook", destination: "https://hooks.example.com/sc", enabled: true }], count: 1 });
      }
      if (String(input).includes("/v1/deliveries")) {
        return Response.json({ deliveries: [{ id: "del_1", rule_id: "rule_1", status: "delivered", last_http_status: 200 }], count: 1 });
      }
      if (String(input).endsWith("/evaluate")) {
        return Response.json({ rule_id: "rule_1", status: "evaluated", events_evaluated: 3, deliveries_triggered: 1, deliveries_succeeded: 1, deliveries_failed: 0 });
      }
      if (init?.method === "PATCH") {
        return Response.json({ id: "rule_1", name: "Watch USDC", entities: [ACCOUNT], kinds: [], channel: "webhook", destination: "https://hooks.example.com/sc", enabled: false });
      }
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch,
  });

  // Without cookie, GET /rules returns empty without hitting upstream
  const emptyRes = await relay(new Request("https://stellarchain.io/api/alerts/rules"));
  assert.equal(emptyRes.status, 200);
  assert.deepEqual(await emptyRes.json(), { rules: [], count: 0 });
  assert.equal(calls.length, 0);

  // Without cookie, PATCH /rules/rule_1 rejects 401
  const unauthPatch = await relay(new Request("https://stellarchain.io/api/alerts/rules/rule_1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  }));
  assert.equal(unauthPatch.status, 401);

  // Create rule mints signed HttpOnly Secure cookie and sets pubnet + user id
  const createRes = await relay(new Request("https://stellarchain.io/api/alerts/rules", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Watch USDC",
      entities: [ACCOUNT],
      kinds: ["account_balance_changed"],
      channel: "webhook",
      destination: "https://hooks.example.com/sc",
      consent_given: true,
    }),
  }));
  assert.equal(createRes.status, 201);
  const setCookie = createRes.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /^sc_alerts_uid=u_[a-f0-9]{32}\.[a-f0-9]{64};.*HttpOnly.*Secure/);
  const cookiePair = setCookie.split(";")[0];
  assert.equal(calls[0].headers.get("authorization"), "Bearer secret-bearer-token");
  const mintedUid = calls[0].headers.get("x-orion-user-id");
  assert.match(mintedUid ?? "", /^u_[a-f0-9]{32}$/);
  assert.equal(JSON.parse(calls[0].body).network, "pubnet");

  // Tampered cookie is rejected and treats GET /rules as empty
  const tamperedCookie = cookiePair.slice(0, -1) + (cookiePair.endsWith("0") ? "1" : "0");
  const tamperedRes = await relay(new Request("https://stellarchain.io/api/alerts/rules", {
    headers: { cookie: tamperedCookie },
  }));
  assert.deepEqual(await tamperedRes.json(), { rules: [], count: 0 });

  // Valid cookie lists rules, evaluates, patches, queries deliveries, and deletes cleanly
  const listRes = await relay(new Request("https://stellarchain.io/api/alerts/rules", { headers: { cookie: cookiePair } }));
  assert.equal((await listRes.json()).rules.length, 1);
  assert.equal(calls[1].headers.get("x-orion-user-id"), mintedUid);

  const evalRes = await relay(new Request("https://stellarchain.io/api/alerts/rules/rule_1/evaluate", {
    method: "POST",
    headers: { cookie: cookiePair },
  }));
  assert.equal((await evalRes.json()).deliveries_succeeded, 1);

  const delivRes = await relay(new Request("https://stellarchain.io/api/alerts/deliveries?rule_id=rule_1&limit=250&ignored=1", {
    headers: { cookie: cookiePair },
  }));
  assert.equal(delivRes.status, 200);
  assert.match(calls[3].url, /\/v1\/deliveries\?rule_id=rule_1&limit=100$/);

  const patchRes = await relay(new Request("https://stellarchain.io/api/alerts/rules/rule_1", {
    method: "PATCH",
    headers: { cookie: cookiePair, "content-type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  }));
  assert.equal((await patchRes.json()).enabled, false);

  const delRes = await relay(new Request("https://stellarchain.io/api/alerts/rules/rule_1", {
    method: "DELETE",
    headers: { cookie: cookiePair },
  }));
  assert.equal(delRes.status, 204);
});

test("alerts relay validates input and rejects unknown paths or disallowed methods", async () => {
  const relay = createAlertsRelay({ readEnv: () => ENV_CONFIGURED, fetcher: (async () => new Response("{}")) as typeof fetch });
  assert.equal((await relay(new Request("http://local/api/alerts/unknown"))).status, 404);
  assert.equal((await relay(new Request("http://local/api/alerts/status", { method: "POST" }))).status, 405);
  const badUrl = await relay(new Request("http://local/api/alerts/rules", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Bad",
      entities: [ACCOUNT],
      channel: "webhook",
      destination: "http://insecure.example.com/hook",
      consent_given: true,
    }),
  }));
  assert.equal(badUrl.status, 400);
});

// --- The write path: who may change rules, how often, how many, and where Orion may be sent.

const RULE = {
  name: "Watch USDC",
  entities: [ACCOUNT],
  kinds: ["account_balance_changed"],
  channel: "webhook",
  destination: "https://hooks.example.com/sc",
  consent_given: true,
};
const SITE = "https://stellarchain.io";

function recordingRelay(options: { held?: number; heldStatus?: number; limiter?: () => ((key: string) => Promise<boolean>) | undefined; now?: () => number } = {}) {
  const calls: { url: string; method: string }[] = [];
  const relay = createAlertsRelay({
    readEnv: () => ENV_CONFIGURED,
    limiter: options.limiter,
    now: options.now,
    fetcher: (async (input: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(input), method });
      if (String(input).endsWith("/healthz")) return Response.json({ status: "ok", channels: { webhook: true, email: false } });
      if (String(input).endsWith("/v1/rules") && method === "GET") {
        if (options.heldStatus) return Response.json({ detail: "storage offline" }, { status: options.heldStatus });
        return Response.json({ rules: Array.from({ length: options.held ?? 0 }, (_, index) => ({ id: `rule_${index}` })), count: options.held ?? 0 });
      }
      if (method === "DELETE") return new Response(null, { status: 204 });
      return Response.json({ rule: { id: "rule_1" } }, { status: method === "POST" ? 201 : 200 });
    }) as typeof fetch,
  });
  const send = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) => relay(new Request(`${SITE}/api/alerts/${path}`, init));
  const create = (body: unknown = RULE, headers: Record<string, string> = {}) =>
    send("rules", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { relay, calls, send, create };
}

async function identity(relay: ReturnType<typeof recordingRelay>): Promise<string> {
  const created = await relay.create();
  assert.equal(created.status, 201);
  return (created.headers.get("set-cookie") ?? "").split(";")[0];
}

test("a webhook destination Orion must not be sent to is refused before anything reaches Orion", async () => {
  // Every attempt counts against the address, so this test stands in for a platform that permits them all.
  const relay = recordingRelay({ limiter: () => async () => true });
  for (const destination of [
    "http://hooks.example.com/sc",
    "https://user:secret@hooks.example.com/sc",
    "https://hooks.example.com:8443/sc",
    "https://127.0.0.1/sc",
    "https://2130706433/sc",
    "https://[::1]/sc",
    "https://localhost/sc",
    "https://intranet/sc",
    "https://printer.local/sc",
    "https://db.internal/sc",
    "https://pubnet.stellarchain.io/alerts/v1/rules",
    "https://alerts.example.test/v1/rules",
    "not a url",
  ]) {
    const response = await relay.create({ ...RULE, destination });
    assert.equal(response.status, 400, destination);
    assert.match((await response.json()).detail, /webhook/i, destination);
  }
  assert.deepEqual(relay.calls, []);

  const cookie = await identity(relay);
  const patch = (body: unknown) => relay.send("rules/rule_1", { method: "PATCH", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await patch({ destination: "https://10.0.0.8/hook" })).status, 400);
  assert.equal((await patch({ enabled: false })).status, 200);
  assert.equal((await patch({ destination: "https://hooks.example.org/next" })).status, 200);
});

test("another site's page cannot change alert rules, and a form post is not accepted as a rule", async () => {
  const relay = recordingRelay();
  const cookie = await identity(relay);
  const before = relay.calls.length;
  const host = "stellarchain.io";
  assert.equal((await relay.create(RULE, { host, origin: "https://evil.example.com" })).status, 403);
  assert.equal((await relay.create(RULE, { host, "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await relay.send("rules/rule_1", { method: "DELETE", headers: { cookie, host, origin: "https://evil.example.com" } })).status, 403);
  assert.equal((await relay.send("rules/rule_1/evaluate", { method: "POST", headers: { cookie, host, "sec-fetch-site": "same-site" } })).status, 403);
  // The browser's verdict stands even when the page claims this site's origin.
  assert.equal((await relay.create(RULE, { host, origin: SITE, "sec-fetch-site": "cross-site" })).status, 403);
  // A page with no origin of its own (a sandboxed frame), an unreadable origin, and an origin with no host to compare.
  assert.equal((await relay.create(RULE, { host, origin: "null" })).status, 403);
  assert.equal((await relay.create(RULE, { host, origin: "stellarchain.io" })).status, 403);
  assert.equal((await relay.create(RULE, { origin: SITE })).status, 403);
  const form = await relay.send("rules", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(RULE) });
  assert.equal(form.status, 415);
  assert.equal(relay.calls.length, before, "nothing refused here reached Orion");

  assert.equal((await relay.create(RULE, { host, origin: SITE, "sec-fetch-site": "same-origin" })).status, 201);
  // A mail client opens the unsubscribe link from elsewhere; its token is the authority.
  assert.notEqual((await relay.send("unsubscribe?token=abc", { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
});

test("this site's own page is recognised by the host it addressed, not by the URL the server reports", async () => {
  // On a Worker or behind a proxy the handler's URL names an internal address.
  const relay = recordingRelay({ limiter: () => async () => true });
  const internal = (headers: Record<string, string>) => relay.relay(new Request("http://localhost:3000/api/alerts/rules", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(RULE),
  }));
  // A current browser states the relationship itself.
  assert.equal((await internal({ host: "stellarchain.io", origin: SITE, "sec-fetch-site": "same-origin" })).status, 201);
  // An older browser sends only the page's origin, which must name the addressed host.
  assert.equal((await internal({ host: "stellarchain.io", origin: SITE })).status, 201);
  assert.equal((await internal({ host: "internal:3000", "x-forwarded-host": "stellarchain.io", origin: SITE })).status, 201);
  assert.equal((await internal({ host: "stellarchain.io", origin: "http://localhost:3000" })).status, 403, "the server's own idea of its URL is not an allowed origin");
  assert.equal((await internal({ host: "stellarchain.io", origin: "https://stellarchain.io.evil.example" })).status, 403);
  // A client that is not a browser sends neither header and carries nobody else's identity.
  assert.equal((await internal({ host: "stellarchain.io" })).status, 201);
});

test("a rule body is refused once it exceeds 16 KiB, whether or not its length was declared", async () => {
  const relay = recordingRelay();
  const large = JSON.stringify({ ...RULE, name: "x".repeat(17 * 1024) });
  const declared = await relay.send("rules", { method: "POST", headers: { "content-type": "application/json", "content-length": String(large.length) }, body: large });
  assert.equal(declared.status, 413);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let sent = 0; sent < 20; sent += 1) controller.enqueue(new TextEncoder().encode("y".repeat(1024)));
      controller.close();
    },
  });
  const undeclared = await relay.relay(new Request(`${SITE}/api/alerts/rules`, {
    method: "POST", headers: { "content-type": "application/json" }, body: stream, duplex: "half",
  } as RequestInit));
  assert.equal(undeclared.status, 413);
  assert.deepEqual(relay.calls, []);
});

test("one address may make ten changes a minute; reads and other addresses are unaffected, and the window reopens", async () => {
  let at = 1_000_000;
  const relay = recordingRelay({ now: () => at });
  const from = (address: string) => relay.create(RULE, { "cf-connecting-ip": address });
  for (let change = 1; change <= 10; change += 1) assert.equal((await from("203.0.113.7")).status, 201, `change ${change}`);
  const refused = await from("203.0.113.7");
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get("retry-after"), "60");
  assert.match((await refused.json()).detail, /Try again in a minute/);
  const upstream = relay.calls.length;
  assert.equal((await relay.send("unsubscribe?token=abc", { headers: { "cf-connecting-ip": "203.0.113.7" } })).status, 429);
  assert.equal(relay.calls.length, upstream, "a refused change does not reach Orion");

  assert.equal((await from("198.51.100.9")).status, 201);
  assert.equal((await relay.send("rules", { headers: { "cf-connecting-ip": "203.0.113.7" } })).status, 200);
  assert.equal((await relay.send("status", { headers: { "cf-connecting-ip": "203.0.113.7" } })).status, 200);

  at += 60_000;
  assert.equal((await from("203.0.113.7")).status, 201);
});

test("where the platform counts changes, its decision is final and its failure permits nothing", async () => {
  const keys: string[] = [];
  const allowed = recordingRelay({ limiter: () => async key => { keys.push(key); return true; } });
  for (let change = 0; change < 12; change += 1) assert.equal((await allowed.create(RULE, { "cf-connecting-ip": "203.0.113.7" })).status, 201);
  assert.deepEqual([...new Set(keys)], ["203.0.113.7"]);

  const denied = recordingRelay({ limiter: () => async () => false });
  assert.equal((await denied.create()).status, 429);
  const broken = recordingRelay({ limiter: () => async () => { throw new Error("limiter unavailable"); } });
  assert.equal((await broken.create()).status, 429);
  assert.deepEqual([...denied.calls, ...broken.calls], []);

  // No platform limiter for this request: the process keeps its own count.
  const local = recordingRelay({ limiter: () => undefined });
  for (let change = 0; change < 10; change += 1) assert.equal((await local.create()).status, 201);
  assert.equal((await local.create()).status, 429);
});

test("a browser identity holds at most twenty rules, and an identity that cannot be counted creates nothing", async () => {
  const full = recordingRelay({ held: 20 });
  const fullCookie = await identity(full);
  const refused = await full.create(RULE, { cookie: fullCookie });
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).detail, /already holds 20 alert rules/);
  assert.equal(full.calls.filter(call => call.method === "POST").length, 1, "only the first rule was sent");

  const room = recordingRelay({ held: 19 });
  assert.equal((await room.create(RULE, { cookie: await identity(room) })).status, 201);

  const uncounted = recordingRelay({ heldStatus: 500 });
  const cookie = await identity(uncounted);
  const failed = await uncounted.create(RULE, { cookie });
  assert.equal(failed.status, 502);
  assert.equal(uncounted.calls.filter(call => call.method === "POST").length, 1);
});

test("the service status is asked of Orion at most once in fifteen seconds", async () => {
  let at = 5_000_000;
  const relay = recordingRelay({ now: () => at });
  const status = async () => (await relay.send("status")).json();
  const expected = { configured: true, reachable: true, status: "ok", channels: { webhook: true, email: false } };
  assert.deepEqual(await status(), expected);
  at += 14_000;
  assert.deepEqual(await status(), expected);
  assert.equal(relay.calls.length, 1);
  at += 1_000;
  assert.deepEqual(await status(), expected);
  assert.equal(relay.calls.length, 2);
});
