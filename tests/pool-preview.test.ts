import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEntity } from "../src/lib/stellar";

const id = "a".repeat(64);
const ref = { kind: "pool", id } as const;
const reserves = [
  { asset: "native", amount: "9007199254740993.0000001" },
  { asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", amount: "25.0000002" },
];
const pool = {
  id, reserves, fee_bp: 30, total_shares: "12.0000001", total_trustlines: "2",
  last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
};

test("pool preview rejects foreign and malformed reserves before showing exact amounts", async (context) => {
  let response: unknown = pool;
  const fetch = context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    assert.equal(new URL(input instanceof Request ? input.url : String(input)).pathname, "/liquidity_pools/" + id);
    return Response.json(response);
  });
  for (const invalid of [
    { ...pool, id: "b".repeat(64) },
    { ...pool, reserves: [{ ...reserves[0], amount: "not observed" }, reserves[1]] },
    { ...pool, reserves: [reserves[0], reserves[0]] },
  ]) {
    response = invalid;
    await assert.rejects(loadEntity(ref), /valid record for this pool/);
  }
  response = pool;
  const detail = await loadEntity(ref);
  assert.equal(detail.title, "XLM / USDC pool");
  assert.equal(detail.fields.find(field => field.label === "Reserve 1")?.value, "9007199254740993.0000001 XLM");
  assert.equal(detail.fields.find(field => field.label === "Reserve 2")?.value, "25.0000002 USDC");
  assert.equal(detail.fields.find(field => field.label === "Trading fee")?.value, "0.30%");
  assert.equal(fetch.mock.callCount(), 4);
});

test("pool preview leaves unreported ancillary values empty with verified reserves", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ id, reserves }));
  const detail = await loadEntity(ref);
  for (const label of ["Trading fee", "Share trustlines", "Total shares", "Last modified ledger", "Updated"]) {
    assert.equal(detail.fields.find(field => field.label === label)?.value, "—");
    assert.equal(detail.fields.find(field => field.label === label)?.ref, undefined);
  }
});
