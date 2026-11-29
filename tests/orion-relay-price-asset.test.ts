import { strict as assert } from "node:assert";
import { test } from "node:test";
import { CEX_LATEST } from "../src/lib/cex-prices";
import { createOrionRelay } from "../src/lib/orion-relay";
import { issuedAssetLookupPath } from "../src/lib/stellar-model";

const spot = { price: 0.2, last_updated_at: "2026-11-12T23:40:00Z" };
const latest = {
  asset: { stellar_asset: "native", symbol: "XLM" },
  quote: { usd: spot, btc: spot },
  sync: { stale: false },
};
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const foreign = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const asset = { asset_code: "USDC", asset_type: "credit_alphanum4", asset_issuer: issuer };
const lookup = issuedAssetLookupPath(`USDC:${issuer}`)!;
const assetPage = (records: unknown[]) => ({ _embedded: { records }, has_more: false });

for (const { name, path, parts, oldBody, newBody, ttl } of [
  {
    name: "CEX latest", path: CEX_LATEST, parts: ["prices", "cex", "latest"], ttl: 60000,
    oldBody: { ...latest, asset: { ...latest.asset, symbol: "BTC" } }, newBody: latest,
  },
  {
    name: "exact issuer lookup", path: lookup, parts: ["assets"], ttl: 10000,
    oldBody: assetPage([{ ...asset, asset_issuer: foreign }]), newBody: assetPage([asset]),
  },
]) {
  test(`${name} leaves rejected evidence retryable and retains verified response bytes`, async () => {
    const broken = JSON.stringify({ ...oldBody, provider_note: "é" }, null, 2);
    const healthy = JSON.stringify({ ...newBody, provider_note: "é" }, null, 2);
    let calls = 0, now = 1000;
    const relay = createOrionRelay(async () => new Response(++calls === 1 ? broken : healthy, {
      headers: { "content-type": "application/hal+json", "latest-ledger": "65361580" },
    }), () => now);
    const read = () => relay(new Request("http://localhost/api/horizon" + path), parts);

    const first = await read();
    assert.equal(first.status, 200);
    assert.equal(await first.text(), broken);
    now += 1000;
    const recovered = await read();
    assert.equal(recovered.status, 200);
    assert.equal(recovered.headers.get("content-type"), "application/hal+json");
    assert.equal(recovered.headers.get("latest-ledger"), "65361580");
    assert.equal(await recovered.text(), healthy);
    assert.equal(calls, 2);
    now += ttl - 1;
    assert.equal(await (await read()).text(), healthy);
    assert.equal(calls, 2);
    now++;
    assert.equal(await (await read()).text(), healthy);
    assert.equal(calls, 3);
  });
}

test("exact issuer lookup caches an empty result with complete evidence", async () => {
  let calls = 0;
  const body = JSON.stringify(assetPage([]), null, 2);
  const relay = createOrionRelay(async () => {
    calls++;
    return new Response(body, { headers: { "content-type": "application/json" } });
  }, () => 1000);
  for (let i = 0; i < 2; i++) {
    const response = await relay(new Request("http://localhost/api/horizon" + lookup), ["assets"]);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), body);
  }
  assert.equal(calls, 1);
});

test("other CEX and asset read shapes keep generic caching", async () => {
  for (const [path, parts] of [
    [`${CEX_LATEST}?quote=USD`, ["prices", "cex", "latest"]],
    ["/prices/cex/candles?quote=USD&interval=1h", ["prices", "cex", "candles"]],
    ["/assets?limit=1", ["assets"]],
    [`${lookup}&order=desc`, ["assets"]],
  ] as const) {
    let calls = 0;
    const relay = createOrionRelay(async () => Response.json({ calls: ++calls }), () => 1000);
    const read = () => relay(new Request("http://localhost/api/horizon" + path), [...parts]);
    assert.deepEqual(await (await read()).json(), { calls: 1 });
    assert.deepEqual(await (await read()).json(), { calls: 1 });
    assert.equal(calls, 1);
  }
});
