import { strict as assert } from "node:assert";
import { test } from "node:test";
import { MONITORING_ORIGIN, monitoredSections } from "../src/lib/browser-monitoring-location";
import { relayPageView } from "../src/lib/page-view-relay";

const endpoint = MONITORING_ORIGIN + "/api/telemetry/page";
const visitor = "198.51.100.47";
const permit = async (key: string) => {
  assert.equal(key, "page:" + visitor);
  return true;
};
const request = (section: string, headers?: Record<string, string>, url = endpoint, body?: string) => new Request(url, {
  method: "POST", body, headers: {
    origin: MONITORING_ORIGIN, "sec-fetch-site": "same-origin", "cf-connecting-ip": visitor,
    "x-public-page": section, "user-agent": "private-browser", "x-forwarded-for": visitor,
    "cf-ipcountry": "GB", ...headers,
  },
});

test("Stats.co receives only a public section and fixed relay metadata", async () => {
  for (const section of ["/", ...monitoredSections.map(name => "/" + name)]) {
    let sent = 0;
    const result = await relayPageView(request(section), permit, async (url, init) => {
      sent++;
      assert.equal(url, "https://stats.co/api/event");
      assert.equal(init?.method, "POST");
      assert.equal(init?.redirect, "manual");
      assert.equal(init?.cache, "no-store");
      assert.ok(init?.signal);
      assert.deepEqual(JSON.parse(String(init?.body)), {
        page: MONITORING_ORIGIN + section, referrer: "", screen_resolution: "",
      });
      assert.deepEqual(Object.fromEntries(new Headers(init?.headers)), {
        "content-type": "application/json; charset=utf-8", "user-agent": "StellarChain",
        "cf-connecting-ip": "192.0.2.1", "x-real-ip": "192.0.2.1", "x-forwarded-for": "192.0.2.1",
      });
      return new Response("private upstream details", { headers: { "set-cookie": "private" } });
    });
    assert.equal(sent, 1);
    assert.equal(result.status, 204);
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.equal(result.headers.has("set-cookie"), false);
    assert.equal(await result.text(), "");
  }
});

test("the page relay refuses private data, foreign origins and tracking opt-outs before counting", async () => {
  let counted = 0;
  const count = async () => { counted++; return true; };
  for (const req of [
    ...["", "ledgers", "/tools", "/search", "/watchlist", "/alerts", "/accounts/private", "/%2F", "//",
      "/assets?q=private", "/ledgers#private", "/accounts,/assets", "/unknown"].map(section => request(section)),
    request("/transactions", { "x-page-section": "/transactions" }),
    ...Array.of<Record<string, string>>({ origin: "https://testnet.stellarchain.io" }, { origin: "" }, { "sec-fetch-site": "cross-site" },
      { "cf-connecting-ip": "bad" }, { referer: MONITORING_ORIGIN + "/search?q=private" },
      { cookie: "session=private" }, { authorization: "private" }, { dnt: "1" }, { "sec-gpc": "1" },
    ).map(headers => request("/", headers)),
    request("/", {}, endpoint + "?private"), request("/", {}, "https://preview.invalid/api/telemetry/page"),
    request("/", { "content-length": "7" }, endpoint, "private"), new Request(endpoint),
  ]) {
    const response = await relayPageView(req, count, async () => { counted++; return new Response(); });
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "");
  }
  assert.equal(counted, 0);
});

test("page counting fails closed without a limiter and never follows redirects or reflects provider details", async () => {
  let hits = 0;
  const redirect = async () => { hits++; return Response.redirect("https://external.invalid/"); };
  assert.equal((await relayPageView(request("/"), undefined, redirect)).status, 503);
  assert.equal((await relayPageView(request("/"), async () => false, redirect)).status, 429);
  assert.equal((await relayPageView(request("/"), async () => { throw Error(); }, redirect)).status, 503);
  assert.equal(hits, 0);
  assert.equal((await relayPageView(request("/"), permit, redirect)).status, 502);
  assert.equal(hits, 1);
  const failed = await relayPageView(request("/"), permit, async () => new Response("private", { status: 503 }));
  assert.equal(failed.status, 502);
  assert.equal(await failed.text(), "");
});

test("provider throttling pauses delivery without retrying or retaining a page view", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1750000000000 });
  let hits = 0;
  const send = async () => ++hits === 1 ? new Response(null, { status: 429, headers: { "retry-after": "20" } }) : new Response();
  assert.equal((await relayPageView(request("/"), permit, send)).status, 429);
  t.mock.timers.tick(19_999);
  assert.equal((await relayPageView(request("/accounts"), permit, send)).status, 429);
  assert.equal(hits, 1);
  t.mock.timers.tick(1);
  assert.equal((await relayPageView(request("/"), permit, send)).status, 204);
  assert.equal(hits, 2);
});
