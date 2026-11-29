import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const issuer = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const otherIssuer = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const searchPath = "/assets?asset_code=uSdC&limit=50&order=desc";
const accountPath = "/assets?asset_issuer=" + issuer + "&limit=50&order=desc";
const directoryPath = "/assets?sort=liquidity_pools&order=asc&limit=30";
const asset = { asset_code: "uSdC", asset_issuer: issuer, asset_type: "credit_alphanum4" };

const page = (records: unknown[]) => JSON.stringify({
  _embedded: { records }, has_more: false, observation: "untouched",
}, null, 2) + "\n";
const reply = (text: string) => new Response(text, { headers: { "content-type": "application/json" } });
const request = (path: string) => new Request("https://explorer.invalid/api/horizon" + path);

for (const { title, path, rejected } of [
  { title: "different Search code case", path: searchPath, rejected: { ...asset, asset_code: "USDC" } },
  { title: "foreign Account issuer", path: accountPath, rejected: { ...asset, asset_issuer: otherIssuer } },
  { title: "null All Assets record", path: directoryPath + "&search=Blue+Bank", rejected: null },
  { title: "foreign exact All Assets issuer", path: directoryPath + "&asset_code=uSdC&asset_issuer=" + issuer,
    rejected: { ...asset, asset_issuer: otherIssuer } },
]) {
  test(`the issued asset relay serves a ${title} without leasing it, then retains exact corrected bytes`, async () => {
    const bad = page([rejected]), good = page([asset]);
    let calls = 0;
    const relay = createOrionRelay(async input => {
      const target = new URL(String(input));
      assert.equal(target.origin, ORION_ORIGIN);
      assert.equal(target.pathname, "/assets");
      assert.deepEqual([...target.searchParams].sort(), [...new URL(path, ORION_ORIGIN).searchParams].sort());
      return reply(++calls === 1 ? bad : good);
    }, () => 10_000);
    const read = () => relay(request(path), ["assets"]);

    const first = await read();
    assert.equal(first.status, 200);
    assert.equal(await first.text(), bad);
    assert.equal(await (await read()).text(), good);
    assert.equal(await (await read()).text(), good);
    assert.equal(calls, 2);
  });
}

test("the issued asset relay shares a scoped opaque cursor flight without leasing its response", async () => {
  const cursor = "older + archive / issued?";
  const path = accountPath + "&cursor=" + encodeURIComponent(cursor);
  const pending = Promise.withResolvers<void>();
  const first = page([asset]);
  const replacement = page([{ ...asset, asset_code: "USD2" }]);
  let calls = 0;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).searchParams.get("cursor"), cursor);
    if (++calls !== 1) return reply(replacement);
    await pending.promise;
    return reply(first);
  }, () => 10_000);
  const read = () => relay(request(path), ["assets"]);
  const together = Promise.all([read(), read()]);
  pending.resolve();
  for (const response of await together) assert.equal(await response.text(), first);
  assert.equal(calls, 1);
  assert.equal(await (await read()).text(), replacement);
  assert.equal(calls, 2);
});

test("issued browsing scope preserves the existing relay lease for another asset request", async () => {
  const body = page([null]);
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return reply(body); }, () => 10_000);
  const path = "/assets?limit=10&order=asc";
  for (let read = 0; read < 2; read++) {
    assert.equal(await (await relay(request(path), ["assets"])).text(), body);
  }
  assert.equal(calls, 1);
});
