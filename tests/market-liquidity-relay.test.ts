import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_LIVE_HEAD_CACHE_MS, ORION_READ_STARTED_AT_HEADER } from "../src/lib/request-control";
import { marketLiquidityReadTime, marketLiquidityWire, marketLiquidityWirePath } from "./fixtures/market-liquidity";

const request = (path = marketLiquidityWirePath, headers?: HeadersInit) => new Request("http://localhost/api/horizon" + path, { headers });
const relayPath = ["markets", "liquidity"];

test("market liquidity retries a wrong network, pair or unit without leasing its bytes", async () => {
  const good = marketLiquidityWire();
  const bad = [{ ...good, network: "testnet" }, { ...good, pair: "USDC/native" }, { ...good, depth_unit: "base_amount" }];
  let calls = 0;
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/markets/liquidity");
    assert.equal(url.searchParams.get("hours"), "24");
    return new Response(JSON.stringify(bad[calls++] ?? good, null, 2), { headers: { "content-type": "application/json" } });
  }, () => marketLiquidityReadTime);
  for (const expected of [...bad, good, good]) {
    const response = await relay(request(), relayPath);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), JSON.stringify(expected, null, 2));
  }
  assert.equal(calls, 4);
});

test("market liquidity only forwards a single exact classic pair and 24-hour JSON read", async () => {
  const attempts: string[] = [];
  const relay = createOrionRelay(async input => {
    attempts.push(String(input));
    return Response.json(marketLiquidityWire());
  }, () => marketLiquidityReadTime);
  const invalid = [marketLiquidityWirePath.replace("hours=24", "hours=48"), marketLiquidityWirePath + "&base=native", marketLiquidityWirePath + "&cursor=1", "/markets/liquidity?base=native&counter=native&hours=24"];
  for (const path of invalid) assert.equal((await relay(request(path), relayPath)).status, 400);
  assert.equal((await relay(request(marketLiquidityWirePath, { accept: "text/event-stream" }), relayPath)).status, 400);
  assert.deepEqual(attempts, []);
});

test("a market liquidity lease expires with the short live cache and retains its read clock", async () => {
  let now = marketLiquidityReadTime, calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return Response.json(marketLiquidityWire());
  }, () => now);
  const started = async () => (await relay(request(), relayPath)).headers.get(ORION_READ_STARTED_AT_HEADER);
  assert.equal(await started(), String(now));
  now += ORION_LIVE_HEAD_CACHE_MS - 1;
  assert.equal(await started(), String(marketLiquidityReadTime));
  assert.equal(calls, 1);
  now++;
  assert.equal(await started(), String(now));
  assert.equal(calls, 2);
});
