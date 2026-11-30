import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { ORION_EPOCH_HEADER } from "../src/lib/network-epoch";

test("a sandbox federation request and its response must belong to the verified network epoch", async t => {
  const deployment = process.env.NEXT_PUBLIC_EXPLORER_NETWORK;
  process.env.NEXT_PUBLIC_EXPLORER_NETWORK = "testnet";
  t.after(() => {
    if (deployment === undefined) delete process.env.NEXT_PUBLIC_EXPLORER_NETWORK;
    else process.env.NEXT_PUBLIC_EXPLORER_NETWORK = deployment;
  });
  const alias = "tips*stellarid.io";
  const request = (epoch?: string) => new Proxy(
    new NextRequest("https://explorer.example/api/federation?" + new URLSearchParams({ type: "name", q: alias }), {
      headers: epoch ? { [ORION_EPOCH_HEADER]: epoch } : undefined,
    }),
    // The framework passes a proxy that exposes ordinary fields without transferring native private state.
    { get: (target, field) => Reflect.get(target, field, target) },
  );
  let now = 1_000;
  let ledger = 3;
  let hash = "a".repeat(64);
  let hold = false;
  let heldSignal: AbortSignal | null | undefined;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let announce!: () => void;
  const started = new Promise<void>(resolve => { announce = resolve; });
  let queries = 0;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://testnet.stellarchain.io");
    assert.equal(new Headers(options?.headers).has(ORION_EPOCH_HEADER), false);
    switch (url.pathname) {
      case "/":
        return Response.json({
          network_passphrase: "Test SDF Network ; September 2015",
          history_elder_ledger: ledger, history_latest_ledger: ledger + 10,
        });
      case "/ledgers":
        return Response.json({ _embedded: { records: [{ sequence: ledger, hash }] } });
      case "/federation": {
        queries++;
        if (hold) {
          heldSignal = options?.signal;
          announce();
          await pending;
        }
        return Response.json({
          definition_version: "federation-v1", network: "testnet", outcome: "found", complete: true, reason: null,
          type: "name", query: alias, name: "tips", source_domain: "stellarid.io", stellar_address: alias,
          account_id: "GDSRO6H2YM6MC6ZO7KORPJXSTUMBMT3E7MZ66CFVNMUAULFG6G2OP32I",
          memo: "001", memo_type: "id", reverse_check: { checked: true, status: "unsupported" },
        });
      }
      default:
        throw new Error("Unexpected upstream path");
    }
  });
  const { GET } = await import("../src/app/api/federation/route");
  assert.equal((await GET(request())).status, 409);
  assert.equal(queries, 0);
  const previous = String(ledger) + "." + hash;
  hold = true;
  const previousRead = GET(request(previous));
  await Promise.race([started, previousRead.then(() => assert.fail("The scoped lookup settled without reaching Orion"))]);
  try {
    now += 16_000;
    ledger = 100;
    hash = "b".repeat(64);
    assert.equal((await GET(request(previous))).status, 409);
  } finally {
    release();
  }
  assert.equal((await previousRead).status, 409);
  assert.equal(heldSignal?.aborted, true);
  hold = false;
  const response = await GET(request(String(ledger) + "." + hash));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).memo, "001");
  assert.equal(queries, 2);
});
