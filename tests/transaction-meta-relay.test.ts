import assert from "node:assert/strict";
import { test } from "node:test";
import { createTransactionMetaRelay } from "../src/lib/transaction-meta-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const hash = "a".repeat(64);
const request = new Request(`https://example.invalid/api/transaction-meta/${hash}`);
const witness = {
  status: "SUCCESS", txHash: hash, ledger: 8, applicationOrder: 1, createdAt: "1796063530",
  envelopeXdr: "AAAA", resultXdr: "AAAA", resultMetaXdr: "AAAA", diagnosticEventsXdr: ["AAAA"],
};

test("the relay submits exactly one known read method and returns only its bounded witness", async () => {
  const relay = createTransactionMetaRelay(async (input, init) => {
    assert.equal(String(input), ORION_ORIGIN + "/rpc");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "manual");
    assert.deepEqual(JSON.parse(String(init?.body)), { jsonrpc: "2.0", id: 1, method: "getTransaction", params: { hash } });
    return Response.json({ jsonrpc: "2.0", id: 1, result: witness });
  });
  const response = await relay(request, hash);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).diagnosticEventsXdr, undefined);
});

test("noncanonical requests and incomplete or contradictory RPC witnesses remain unavailable", async () => {
  let calls = 0;
  let result: object = witness;
  const relay = createTransactionMetaRelay(async () => {
    calls++;
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  });
  assert.equal((await relay(new Request(request.url + "?method=getNetwork"), hash)).status, 400);
  assert.equal((await relay(request, "../rpc")).status, 400);
  assert.equal(calls, 0);
  result = { status: "NOT_FOUND" };
  assert.equal((await relay(request, hash)).status, 404);
  result = { ...witness, txHash: "b".repeat(64) };
  assert.equal((await relay(request, hash)).status, 502);
});

test("oversized and old-epoch responses are cancelled before they can be admitted", async () => {
  let cancelled = 0;
  const response = (size?: number) => new Response(new ReadableStream<Uint8Array>({
    start(controller) { if (size !== undefined) controller.enqueue(new Uint8Array(size)); },
    cancel() { cancelled++; },
  }), { headers: { "content-type": "application/json" } });
  const tooLarge = createTransactionMetaRelay(async () => response(6 * 1024 * 1024 + 1));
  assert.equal((await tooLarge(request, hash)).status, 502);
  const scope = new AbortController();
  const started = Promise.withResolvers<AbortSignal>();
  const relay = createTransactionMetaRelay(async (_input, init) => {
    started.resolve(init!.signal!);
    return response();
  });
  const pending = relay(request, hash, scope.signal);
  const upstream = await started.promise;
  await new Promise<void>(resolve => setImmediate(resolve));
  scope.abort();
  assert.equal(upstream.aborted, true);
  assert.equal((await pending).status, 502);
  assert.equal(cancelled, 2);
});
