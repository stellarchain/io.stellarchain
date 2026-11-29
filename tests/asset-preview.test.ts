import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { loadEntity } from "../src/lib/stellar";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const otherIssuer = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const asset = { kind: "asset", id: `uSdC:${issuer}` } as const;

function serveCollection(context: TestContext, records: unknown[], hasMore = false) {
  return context.mock.method(globalThis, "fetch", async () => Response.json({
    _embedded: { records }, _links: {}, has_more: hasMore,
  }));
}

test("an issued asset preview rejects a same-code response from a different issuer", async (context) => {
  serveCollection(context, [{
    asset_code: "uSdC", asset_issuer: otherIssuer, asset_type: "credit_alphanum4",
    accounts: { authorized: 1, unauthorized: 0, authorized_to_maintain_liabilities: 0 },
    balances: { authorized: "10.0000000" },
  }]);
  await assert.rejects(loadEntity(asset), /verified record for this asset/);
});

test("an issued asset preview uses the exact limit-one lookup and visible fields", async (context) => {
  const fetch = serveCollection(context, [{
    asset_code: "uSdC", asset_issuer: issuer, asset_type: "credit_alphanum4",
  }]);
  const preview = await loadEntity(asset);
  const [input] = fetch.mock.calls[0].arguments;
  const url = new URL(input instanceof Request ? input.url : String(input));
  assert.equal(url.pathname, "/assets");
  assert.equal(url.searchParams.get("asset_code"), "uSdC");
  assert.equal(url.searchParams.get("asset_issuer"), issuer);
  assert.equal(url.searchParams.get("limit"), "1");
  assert.equal(preview.title, "uSdC asset");
  assert.deepEqual(preview.fields.map(({ label, value }) => ({ label, value })), [
    { label: "Asset code", value: "uSdC" },
    { label: "Issuer", value: issuer },
    { label: "Type", value: "credit_alphanum4" },
  ]);
});

for (const hasMore of [false, true]) {
  test(`an empty issued preview distinguishes ${hasMore ? "a continuation" : "a settled empty response"}`, async (context) => {
    serveCollection(context, [], hasMore);
    await assert.rejects(loadEntity(asset), hasMore ? /verified record for this asset/ : /No issued assets/);
  });
}

test("a native XLM alias still shows the ledger's supply", async (context) => {
  const fetch = serveCollection(context, [{ total_coins: "9007199254740993.0000001" }]);
  const preview = await loadEntity({ kind: "asset", id: "xlm" });
  const [input] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(input instanceof Request ? input.url : String(input)).pathname, "/ledgers");
  assert.equal(preview.title, "Stellar Lumens");
  assert.equal(preview.fields.find(field => field.label === "Total supply")?.value, "9007199254740993.0000001 XLM");
});

test("an unqualified asset preview leaves symbol discovery to its page", async (context) => {
  const fetch = serveCollection(context, []);
  await assert.rejects(loadEntity({ kind: "asset", id: "uSdC" }), /issued asset identity/);
  assert.equal(fetch.mock.callCount(), 0);
});
