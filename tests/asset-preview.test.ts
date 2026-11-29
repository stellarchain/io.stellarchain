import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { loadEntityPreview } from "../src/lib/entity-preview";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const otherIssuer = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const asset = { kind: "asset", id: `uSdC:${issuer}` } as const;
const ledger = { sequence: 65361580, paging_token: "65361580", closed_at: "2026-11-07T23:25:42Z" };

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
  await assert.rejects(loadEntityPreview(asset), /verified record for this asset/);
});

test("an issued asset preview uses the exact limit-one lookup and visible fields", async (context) => {
  const fetch = serveCollection(context, [{
    asset_code: "uSdC", asset_issuer: issuer, asset_type: "credit_alphanum4",
  }]);
  const preview = await loadEntityPreview(asset);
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
    await assert.rejects(loadEntityPreview(asset), hasMore ? /verified record for this asset/ : /No issued assets/);
  });
}

test("a native XLM alias still shows the ledger's supply", async (context) => {
  const fetch = serveCollection(context, [{ ...ledger, total_coins: "922337203685.4775807" }]);
  const preview = await loadEntityPreview({ kind: "asset", id: "xlm" });
  const [input] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(input instanceof Request ? input.url : String(input)).pathname, "/ledgers");
  assert.equal(preview.title, "Stellar Lumens");
  assert.equal(preview.fields.find(field => field.label === "Total supply")?.value, "922337203685.4775807 XLM");
});

for (const { description, records } of [
  { description: "the newest ledger is unavailable", records: [] },
  { description: "supply is missing", records: [ledger] },
  { description: "supply exceeds a signed ledger amount", records: [{ ...ledger, total_coins: "922337203685.4775808" }] },
  { description: "the ledger identity conflicts", records: [{ ...ledger, paging_token: "1", total_coins: "100.0000001" }] },
]) {
  test(`a native XLM preview marks supply unavailable when ${description}`, async (context) => {
    serveCollection(context, records);
    const preview = await loadEntityPreview({ kind: "asset", id: "XLM" });
    assert.equal(preview.fields.find(field => field.label === "Total supply")?.value, "—");
  });
}

test("an unqualified asset preview leaves symbol discovery to its page", async (context) => {
  const fetch = serveCollection(context, []);
  await assert.rejects(loadEntityPreview({ kind: "asset", id: "uSdC" }), /issued asset identity/);
  assert.equal(fetch.mock.callCount(), 0);
});
