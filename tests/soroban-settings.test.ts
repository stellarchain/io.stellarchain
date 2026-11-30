import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { parseSorobanSettings } from "../src/lib/soroban-settings";
import { sorobanSettingsFixture as payload } from "./fixtures/soroban-settings";

const path = "/network/soroban_settings";

test("the relay admits scoped Soroban settings and rejects unlisted network reads", async () => {
  const upstream: string[] = [];
  const relay = createOrionRelay(async (input) => {
    upstream.push(String(input));
    return Response.json(payload);
  });
  const request = (query = "", accept = "application/json") =>
    new Request(`https://explorer.invalid/api/horizon${path}${query}`, { headers: { accept } });
  const segments = ["network", "soroban_settings"];
  assert.equal((await relay(request("?debug=1"), segments)).status, 400);
  assert.equal((await relay(request("", "text/event-stream"), segments)).status, 400);
  assert.equal((await relay(request(), ["network", "private"])).status, 400);
  const response = await relay(request(), segments);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), payload);
  assert.deepEqual(upstream, [ORION_ORIGIN + path]);
});

test("invalid Soroban settings are not leased across a healthy retry", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(++calls === 1
    ? { ...payload, snapshot: { ...payload.snapshot, through_ledger: "65740987" } }
    : payload));
  const request = new Request(`https://explorer.invalid/api/horizon${path}`);
  const segments = ["network", "soroban_settings"];
  assert.equal((await relay(request, segments)).status, 502);
  assert.equal((await relay(request, segments)).status, 200);
  assert.equal((await relay(request, segments)).status, 200);
  assert.equal(calls, 2);
});

test("snapshot precision and duplicate configuration facts must agree", () => {
  assert.throws(() => parseSorobanSettings({
    ...payload,
    as_of: "2026-11-29T22:23:58.123456Z",
    snapshot: { ...payload.snapshot, closed_at: "2026-11-29T22:23:58.123457Z" },
  }), /inconsistent/);
  assert.throws(() => parseSorobanSettings({
    ...payload, compute: { ...payload.compute, last_modified_ledger: "1" },
  }), /inconsistent/);
  const archival = { max_entry_ttl: "3110400" };
  assert.throws(() => parseSorobanSettings({
    ...payload, state_archival: archival, rent_model: { max_entry_ttl: "1" },
  }), /inconsistent/);
  const signedRent = parseSorobanSettings({
    ...payload, state_archival: archival, rent_model: { ...archival, rent_fee_1kb_low_stroops: "-625" },
  });
  assert.equal(signedRent.rent_model?.rent_fee_1kb_low_stroops, "-625");
});
