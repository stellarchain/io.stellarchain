import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEntityPreview } from "../src/lib/entity-preview";
import { NATIVE_USDC_POOL } from "./fixtures/classic-pool";

const id = NATIVE_USDC_POOL;
const ref = { kind: "pool", id } as const;
const reserves = [
  { asset: "native", amount: "922337203685.4775807" },
  { asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", amount: "25.0000002" },
];
const pool = {
  id, reserves, fee_bp: 30, total_shares: "12.0000001", total_trustlines: "2",
  last_modified_ledger: 65361580, last_modified_time: "2026-11-07T23:25:42Z",
};

test("pool preview rejects foreign and malformed reserves before showing facts", async (context) => {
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
    await assert.rejects(loadEntityPreview(ref), /valid record for this pool/);
  }
  response = pool;
  const detail = await loadEntityPreview(ref);
  // A code alone is not an asset: the issued reserve is named with its issuer.
  assert.equal(detail.title, "XLM / USDC (GA5Z…KZVN) pool");
  assert.deepEqual(detail.fields, [
    { label: "Pool ID", value: id },
    { label: "Trading fee", value: "0.30%" },
    { label: "Share trustlines", value: "2" },
  ]);
  assert.equal(fetch.mock.callCount(), 4);
});

test("pool preview leaves unreported fee and trustlines empty with verified reserves", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ id, reserves }));
  const detail = await loadEntityPreview(ref);
  assert.deepEqual(detail.fields, [
    { label: "Pool ID", value: id },
    { label: "Trading fee", value: "—" },
    { label: "Share trustlines", value: "—" },
  ]);
});
