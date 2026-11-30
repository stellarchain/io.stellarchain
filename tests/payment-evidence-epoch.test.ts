import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";
import { ORION_EPOCH_HEADER } from "../src/lib/network-epoch";
import type { OrionEpochReader } from "../src/lib/network-epoch-relay";

test("payment evidence pins its sequential relay reads to one retained sandbox history", async t => {
  const previous = process.env.NEXT_PUBLIC_EXPLORER_NETWORK;
  process.env.NEXT_PUBLIC_EXPLORER_NETWORK = "testnet";
  const registry = globalThis as typeof globalThis & { [key: symbol]: OrionEpochReader | undefined };
  const key = Symbol.for("stellarchain.orion-epoch.testnet");
  const first = { token: `2.${"a".repeat(64)}`, signal: new AbortController().signal };
  const second = { token: `2.${"b".repeat(64)}`, signal: new AbortController().signal };
  let witness = first;
  let resetDuringOperation = true;
  registry[key] = async () => witness;
  t.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_EXPLORER_NETWORK;
    else process.env.NEXT_PUBLIC_EXPLORER_NETWORK = previous;
    delete registry[key];
  });
  const { operation, tx } = await import("./fixtures/payment-receipt");
  const observed: string[] = [];
  t.mock.method(globalThis, "fetch", async (request: string, options?: RequestInit) => {
    const url = new URL(request);
    assert.equal(url.origin, "https://testnet.stellarchain.io");
    assert.equal(new Headers(options?.headers).get(ORION_EPOCH_HEADER), null);
    observed.push(url.pathname);
    if (url.pathname === `/operations/${operation.id}`) {
      if (resetDuringOperation) witness = second;
      return Response.json(operation);
    }
    return Response.json(tx);
  });
  const { GET } = await import("../src/app/api/evidence/payments/[id]/route");
  const request = () => new Request(`https://testnet.explorer.test/api/evidence/payments/${operation.id}`);
  const context = () => ({ params: Promise.resolve({ id: operation.id }) });
  assert.equal((await GET(request(), context())).status, 409);
  assert.deepEqual(observed, [`/operations/${operation.id}`]);
  resetDuringOperation = false;
  const fresh = await GET(request(), context());
  assert.equal(fresh.status, 200);
  const { payload } = await verifyEvidenceBundle(await fresh.text());
  assert.equal(payload.network, "testnet");
  assert.equal(payload.history, second.token);
  assert.deepEqual(observed, [`/operations/${operation.id}`, `/operations/${operation.id}`, `/transactions/${tx.hash}`]);
});
