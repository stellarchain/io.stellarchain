import { strict as assert } from "node:assert";
import { test } from "node:test";
import { assetTransfersPath, parseAssetTransfers } from "../src/lib/asset-transfers";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_LIVE_HEAD_CACHE_MS } from "../src/lib/request-control";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const otherIssuer = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const issued = `USDC:${issuer}`;
const transfer = {
  id: "281245784371527681:2",
  paging_token: "281245784371527681:2",
  operation_id: "281245784371527681",
  kind: "payment",
  from: issuer,
  to: otherIssuer,
  amount: "9007199254740993.0000001",
  transaction_hash: "f".repeat(64),
  successful: true,
  created_at: "2026-11-14T23:33:47Z",
};

for (const asset of ["native", issued]) {
  for (const cursor of ["", "281245784371527682:4"]) {
    test(`${asset} ${cursor ? "continuation" : "head"} leaves rejected movement evidence retryable`, async () => {
      const path = assetTransfersPath(asset, cursor);
      const expected = new URL(path, "https://orion.invalid");
      const foreignAsset = `USDC:${otherIssuer}`;
      const healthy = { asset, _embedded: { records: [{ ...transfer, asset }] }, has_more: false, provider_note: "é" };
      const foreign = cursor
        ? { ...healthy, _embedded: { records: [{ ...transfer, asset: foreignAsset }] } }
        : { ...healthy, asset: foreignAsset };
      const raw = (value: unknown) => JSON.stringify(value, null, 2);
      let reads = 0, now = 1000;
      const relay = createOrionRelay(async input => {
        const requested = new URL(String(input));
        assert.equal(requested.pathname, expected.pathname);
        assert.equal(requested.searchParams.get("cursor"), cursor || null);
        return new Response(++reads === 1 ? raw(foreign) : raw(healthy), {
          headers: { "content-type": "application/hal+json", "latest-ledger": "65482609" },
        });
      }, () => now);
      const read = () => relay(new Request("http://localhost/api/horizon" + path), expected.pathname.slice(1).split("/"));

      const first = await read();
      assert.equal(first.status, 200);
      const body = await first.text();
      assert.equal(body, raw(foreign));
      assert.throws(() => parseAssetTransfers(JSON.parse(body), asset), /could not be verified/);
      now += 1000;
      const recovered = await read();
      assert.equal(recovered.headers.get("latest-ledger"), "65482609");
      assert.equal(await recovered.text(), raw(healthy));
      assert.equal(reads, 2);
      now += ORION_LIVE_HEAD_CACHE_MS - 1;
      assert.equal(await (await read()).text(), raw(healthy));
      assert.equal(reads, cursor ? 3 : 2);
      now++;
      assert.equal(await (await read()).text(), raw(healthy));
      assert.equal(reads, cursor ? 4 : 3);
    });
  }
}

test("neighboring asset transfer query shapes retain the generic relay contract", async () => {
  for (const query of ["limit=3&order=desc", "limit=50&order=asc", "limit=50&order=desc&limit=50", "limit=50&order=desc&cursor=", "limit=50&order=desc&kind=payment"]) {
    let reads = 0;
    const relay = createOrionRelay(async () => Response.json({ reads: ++reads }), () => 1000);
    const read = () => relay(new Request("http://localhost/api/horizon/assets/native/transfers?" + query), ["assets", "native", "transfers"]);
    assert.deepEqual(await (await read()).json(), { reads: 1 });
    assert.deepEqual(await (await read()).json(), { reads: 1 });
    assert.equal(reads, 1);
  }
});

test("the relay retries an asset transfer page with a contradictory continuation", async () => {
  const path = assetTransfersPath(issued, "281245784371527682:1");
  const route = new URL(path, "https://pubnet.stellarchain.io");
  const good = { asset: issued, _embedded: { records: [{ ...transfer, asset: issued }] }, has_more: false };
  const bad = { ...good, has_more: true, _links: { next: { href: assetTransfersPath("native", transfer.paging_token) } } };
  let reads = 0;
  const relay = createOrionRelay(async () => Response.json(++reads === 1 ? bad : good), () => 1000);
  const read = () => relay(new Request("http://localhost/api/horizon" + path), route.pathname.slice(1).split("/"));
  assert.deepEqual(await (await read()).json(), bad);
  assert.deepEqual(await (await read()).json(), good);
  assert.equal(reads, 2);
});

test("an asset transfer cursor read shares active work and can recover immediately after window rejection", async () => {
  const path = assetTransfersPath(issued, "opaque B / +");
  const route = new URL(path, "https://pubnet.stellarchain.io");
  const bad = { asset: issued, _embedded: { records: [{ ...transfer, asset: issued, paging_token: "opaque A / +" }] }, has_more: true };
  const good = { ...bad, _embedded: { records: [{ ...transfer, asset: issued, paging_token: "opaque C / +" }] }, has_more: false };
  // The current request alone cannot prove that `opaque A` was already visited.
  assert.doesNotThrow(() => parseAssetTransfers(bad, issued, path));
  const gate = Promise.withResolvers<void>();
  let reads = 0;
  const relay = createOrionRelay(async () => {
    if (++reads > 1) return Response.json(good);
    await gate.promise;
    return Response.json(bad);
  }, () => 1000);
  const read = () => relay(new Request("http://localhost/api/horizon" + path), route.pathname.slice(1).split("/"));
  const first = read(), concurrent = read();
  gate.resolve();
  assert.deepEqual(await (await first).json(), bad);
  assert.deepEqual(await (await concurrent).json(), bad);
  assert.equal(reads, 1);
  assert.deepEqual(await (await read()).json(), good);
  assert.equal(reads, 2);
});
