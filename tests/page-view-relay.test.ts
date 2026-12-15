import { strict as assert } from "node:assert";
import { test } from "node:test";
import { MONITORING_ORIGIN } from "../src/lib/browser-monitoring-location";
import { pageLabels } from "../src/lib/page-counts";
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

test("each page request hands only its approved label to the durable counter", async () => {
  for (const label of pageLabels) {
    const calls: unknown[] = [];
    const result = await relayPageView(request(label), permit, async (...args) => {
      calls.push(args);
      return true;
    });
    assert.deepEqual(calls, [[label]]);
    assert.equal(result.status, 202);
    assert.equal(result.headers.get("cache-control"), "no-store");
    assert.equal(result.headers.has("set-cookie"), false);
    assert.equal(await result.text(), "");
  }
});

test("the page relay refuses private data, foreign origins and tracking opt-outs before counting", async () => {
  let counted = 0;
  const count = async () => { counted++; return true; };
  for (const req of [
    ...["", "ledgers", "/tools/input", "/search/private", "/watchlist/private", "/alerts", "/accounts/private", "/%2F", "//",
      "/assets?q=private", "/ledgers#private", "/accounts,/assets", "/unknown"].map(section => request(section)),
    request("/transactions", { "x-page-section": "/transactions" }),
    ...Array.of<Record<string, string>>({ origin: "https://testnet.stellarchain.io" }, { origin: "" }, { "sec-fetch-site": "cross-site" },
      { "cf-connecting-ip": "bad" }, { referer: MONITORING_ORIGIN + "/search?q=private" },
      { cookie: "session=private" }, { authorization: "private" }, { dnt: "1" }, { "sec-gpc": "1" },
    ).map(headers => request("/", headers)),
    request("/", {}, endpoint + "?private"), request("/", {}, "https://preview.invalid/api/telemetry/page"),
    request("/", { "content-length": "7" }, endpoint, "private"), new Request(endpoint),
  ]) {
    const response = await relayPageView(req, count, count);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "");
  }
  assert.equal(counted, 0);
});

test("local limits stay explicit and a failed or full queue never reports acceptance", async () => {
  let hits = 0;
  const count = async () => { hits++; return false; };
  assert.equal((await relayPageView(request("/"), undefined, count)).status, 503);
  const limited = await relayPageView(request("/validators"), async () => false, count);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
  assert.equal((await relayPageView(request("/"), async () => { throw Error(); }, count)).status, 503);
  assert.equal(hits, 0);
  assert.equal((await relayPageView(request("/"), permit, count)).status, 503);
  assert.equal(hits, 1);
  const failed = await relayPageView(request("/"), permit, async () => { throw Error("private"); });
  assert.equal(failed.status, 503);
  assert.equal(await failed.text(), "");
});
