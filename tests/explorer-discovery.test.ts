import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  quoteInUsdc,
  sumAssetUnits,
  priceChange,
  USDC,
  assetKey,
  metricPoints,
  assetTrustlineCount,
} from "../src/lib/explorer-discovery";
import { createOrionRelay } from "../src/lib/orion-relay";

test("asset trustline totals include all three states and retain reported zero", () => {
  assert.equal(assetTrustlineCount({ authorized: 10, unauthorized: 3, authorized_to_maintain_liabilities: 2 }), 15);
  assert.equal(assetTrustlineCount({ authorized: 0, unauthorized: 0, authorized_to_maintain_liabilities: 0 }), 0);
  assert.equal(assetTrustlineCount({ authorized: 1, unauthorized: 0, authorized_to_maintain_liabilities: 0, total: 100 }), 1);
});

test("missing or malformed asset trustline states remain unavailable", () => {
  for (const value of [undefined, null, [], {}, { authorized: 3 }])
    assert.equal(assetTrustlineCount(value), null);
  for (const value of [undefined, null, -1, 0.5, NaN, Infinity, "3", "", false])
    assert.equal(assetTrustlineCount({ authorized: 1, unauthorized: value, authorized_to_maintain_liabilities: 0 }), null);
});

test("asset trustline totals reject integers and sums that cannot be represented exactly", () => {
  assert.equal(assetTrustlineCount({ authorized: Number.MAX_SAFE_INTEGER + 1, unauthorized: 0, authorized_to_maintain_liabilities: 0 }), null);
  assert.equal(assetTrustlineCount({ authorized: Number.MAX_SAFE_INTEGER, unauthorized: 1, authorized_to_maintain_liabilities: 0 }), null);
});

test("DEX reference prices respect issuer identity, direction, and native bridges", () => {
  const pairs = [
    { base_asset: "native", counter_asset: USDC, value: "0.2" },
    { base_asset: "AQUA:issuerA", counter_asset: "native", value: "0.0015" },
    { base_asset: USDC, counter_asset: "EURC:issuerB", value: "0.8" },
  ];
  assert.equal(quoteInUsdc("native", pairs), 0.2);
  assert.equal(quoteInUsdc("AQUA:issuerA", pairs), 0.0003);
  assert.equal(quoteInUsdc("EURC:issuerB", pairs), 1.25);
  assert.equal(quoteInUsdc("AQUA:issuerB", pairs), null);
  assert.equal(quoteInUsdc("unknown", []), null);
  assert.equal(
    quoteInUsdc("native", [
      { base_asset: USDC, counter_asset: "native", value: "0" },
    ]),
    null,
  );
});
test("supply totals retain seven decimals across all on-chain balance locations", () => {
  assert.equal(
    sumAssetUnits([
      "210867321.4162848",
      "33694.9569605",
      "96465703.2673373",
      "2543545.0941465",
    ]),
    "309910264.7347291",
  );
  assert.equal(
    sumAssetUnits(["9007199254740993.0000001", "0.0000002"]),
    "9007199254740993.0000003",
  );
  assert.equal(assetKey("XLM"), "native");
  assert.equal(priceChange(null, 2), null);
  assert.equal(priceChange(2, 0), null);
  assert.equal(priceChange(3, 2), 50);
});
test("dimensional metrics retain independent series rather than adding prices", () => {
  const data = metricPoints([
    {
      timestamp: "2026-01-01",
      breakdown: [
        { asset: "A", value: "2" },
        { asset: "B", value: "5" },
      ],
    },
    { timestamp: "2026-01-02", breakdown: [{ asset: "B", value: "8" }] },
  ]);
  assert.equal(data[0].series, "A");
  assert.equal(data[1].value, 5);
  assert.equal(data[2].series, "B");
});
test("discovery read routes support pools, claimable balances, and market reads", async () => {
  const relay = createOrionRelay(async () => Response.json({ ok: true }));
  for (const collection of [
    "liquidity_pools",
    "claimable_balances",
    "trades",
  ]) {
    assert.equal(
      (
        await relay(new Request(`http://localhost/api/horizon/${collection}`), [
          collection,
        ])
      ).status,
      200,
    );
  }
  assert.equal(
    (await relay(new Request("http://localhost/api/horizon/rpc"), ["rpc"]))
      .status,
    400,
  );
});

test("seven-day changes use UTC dates and do not substitute a missing bucket",async()=>{
  const { marketChange }=await import("../src/lib/explorer-discovery");
  const pair=(value:string)=>[{base_asset:"native",counter_asset:USDC,value}];
  const days=[{timestamp:"2026-11-03T00:00:00Z",breakdown:pair("0.3")},{timestamp:"2026-10-27T00:00:00Z",breakdown:pair("0.2")}];
  assert.ok(Math.abs(marketChange("native",days,7)!-50)<1e-10);
  assert.equal(marketChange("native",[days[0],{timestamp:"2026-10-26T00:00:00Z",breakdown:pair("0.2")}],7),null);
});
