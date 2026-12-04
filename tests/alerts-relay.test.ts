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
        return Response.json({ rule: { id: "rule_1", name: "Watch USDC", entities: [ACCOUNT], kinds: ["account_balance_changed"], channel: "webhook", destination: "https://hooks.example.test/sc", enabled: true } }, { status: 201 });
      }
      if (String(input).endsWith("/v1/rules") && init?.method === "GET") {
        return Response.json({ rules: [{ id: "rule_1", name: "Watch USDC", entities: [ACCOUNT], kinds: [], channel: "webhook", destination: "https://hooks.example.test/sc", enabled: true }], count: 1 });
      }
      if (String(input).includes("/v1/deliveries")) {
        return Response.json({ deliveries: [{ id: "del_1", rule_id: "rule_1", status: "delivered", last_http_status: 200 }], count: 1 });
      }
      if (String(input).endsWith("/evaluate")) {
        return Response.json({ rule_id: "rule_1", status: "evaluated", events_evaluated: 3, deliveries_triggered: 1, deliveries_succeeded: 1, deliveries_failed: 0 });
      }
      if (init?.method === "PATCH") {
        return Response.json({ id: "rule_1", name: "Watch USDC", entities: [ACCOUNT], kinds: [], channel: "webhook", destination: "https://hooks.example.test/sc", enabled: false });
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
      destination: "https://hooks.example.test/sc",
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
