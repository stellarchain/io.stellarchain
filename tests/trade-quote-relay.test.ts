import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrionRelay } from "../src/lib/orion-relay";
test("public DEX aggregation reads remain confined to Orion", async () => {
  let target = "";
  const relay = createOrionRelay(async (url) => {
    target = String(url);
    return Response.json({ _embedded: { records: [] } });
  });
  const response = await relay(new Request("http://localhost/api/horizon/trade_aggregations?limit=1&counter_asset_type=native"), ["trade_aggregations"]);
  assert.equal(response.status, 200);
  assert.equal(new URL(target).hostname, "pubnet.stellarchain.io");
});
