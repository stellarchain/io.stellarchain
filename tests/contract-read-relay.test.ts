import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeToScVal } from "@stellar/stellar-sdk/base";
import { createContractReadRelay } from "../src/lib/contract-read-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const native = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
const usdc = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const holder = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const decimals = { contractId: native, asset: "XLM", function: "decimals" };
const balance = { contractId: usdc, asset: "USDC:" + holder, function: "balance", address: holder };
const decimalsXdr = nativeToScVal(7, { type: "u32" }).toXDR("base64");
const exactBalance = "90071992547409930001";
const balanceXdr = nativeToScVal(BigInt(exactBalance), { type: "i128" }).toXDR("base64");
const path = "http://localhost/api/contracts/read";

function request(value: unknown, options: RequestInit = {}) {
  return new Request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value), ...options });
}

function providerResult(patch: Record<string, unknown> = {}) {
  return {
    contract_id: native, function: "decimals", network: "public", latest_ledger: "65740951",
    as_of: "2026-11-29T22:20:53Z", ok: true, read_only: true, submitted: false, writes: false, requires_auth: false,
    error: null, result: 7, result_xdr: decimalsXdr, min_resource_fee: "811",
    cost: { cpu_instructions: null, memory_bytes: "1234" }, footprint: { read_only: [], read_write: [] },
    ...patch,
  };
}

test("only an exact SAC identity and explicitly typed inputs reach Orion", async () => {
  const calls: unknown[] = [];
  const relay = createContractReadRelay(async (url, init) => {
    calls.push([url, init?.method, JSON.parse(String(init?.body))]);
    assert.equal(init?.redirect, "manual");
    assert.equal(init?.cache, "no-store");
    return Response.json(calls.length === 1 ? providerResult() : providerResult({
      contract_id: usdc, function: "balance", result: exactBalance, result_xdr: balanceXdr,
    }));
  });
  for (const invalid of [
    { ...decimals, contractId: usdc },
    { ...decimals, asset: "xlm" },
    { ...decimals, function: "transfer" },
    { ...decimals, envelope: "AAAB" },
    { ...decimals, address: holder },
    { ...balance, address: "GABC" },
    { ...balance, args: [{ xdr: balanceXdr }] },
  ]) assert.equal((await relay(request(invalid))).status, 400);
  assert.equal((await relay(request(decimals, { headers: { "content-type": "text/plain" } }))).status, 415);
  assert.equal((await relay(new Request(path, { method: "GET" }))).status, 405);
  assert.equal((await relay(new Request(path + "?method=sendTransaction", { method: "POST" }))).status, 400);
  assert.equal((await relay(request(decimals, { body: JSON.stringify("a".repeat(1200)) }))).status, 413);
  assert.deepEqual(calls, []);

  const first = await relay(request(decimals));
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.deepEqual(await first.json(), {
    contractId: native, function: "decimals", ledger: 65740951, observedAt: "2026-11-29T22:20:53Z",
    status: "succeeded", valueType: "u32", value: "7", resultXdr: decimalsXdr,
    minResourceFee: "811", cpuInstructions: null, memoryBytes: "1234",
  });
  const second = await relay(request(balance));
  assert.equal(second.status, 200);
  assert.equal((await second.json()).value, exactBalance);
  assert.deepEqual(calls, [
    [ORION_ORIGIN + "/contracts/" + native + "/simulate", "POST", { function: "decimals", args: [] }],
    [ORION_ORIGIN + "/contracts/" + usdc + "/simulate", "POST", { function: "balance", args: [{ type: "address", value: holder }] }],
  ]);
});

test("mismatched identity, invalid ledger, execution flags and contradictory typed evidence are rejected", async () => {
  for (const invalid of [
    { contract_id: usdc }, { function: "balance" }, { network: "testnet" }, { latest_ledger: "0" },
    { as_of: "today" }, { read_only: false }, { submitted: true }, { writes: true }, { requires_auth: true },
    { footprint: { read_only: [], read_write: ["AAAA"] } },
    { result: 18 }, { result: "7" }, { result_xdr: balanceXdr }, { result_xdr: "AAAA" },
  ]) {
    const relay = createContractReadRelay(async () => Response.json(providerResult(invalid)));
    assert.equal((await relay(request(decimals))).status, 502, JSON.stringify(invalid));
  }
});

test("Retry-After blocks repeat simulations, then preserves verified failure and recovery", async () => {
  let reads = 0;
  let now = 1000;
  const rateLimited = Response.json({ detail: "Do not surface raw upstream text" }, { status: 429, headers: { "retry-after": "4" } });
  const failure = Response.json(providerResult({ ok: false, error: "Contract error", result: null, result_xdr: null }));
  const relay = createContractReadRelay(async () => [rateLimited, failure, Response.json(providerResult())][reads++], () => now);
  const limited = await relay(request(decimals));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "4");
  assert.doesNotMatch(await limited.text(), /raw upstream text/);

  const immediate = await relay(request(decimals));
  assert.equal(immediate.status, 429);
  assert.equal(immediate.headers.get("retry-after"), "4");
  assert.equal(immediate.headers.get("cache-control"), "no-store");
  assert.equal((await relay(request({ ...decimals, function: "transfer" }))).status, 400);
  now = 3500;
  const cooling = await relay(request(decimals));
  assert.equal(cooling.status, 429);
  assert.equal(cooling.headers.get("retry-after"), "2");
  assert.equal(reads, 1);

  now = 5000;
  const failed = await relay(request(decimals));
  assert.equal(failed.status, 200);
  assert.deepEqual(await failed.json(), {
    contractId: native, function: "decimals", ledger: 65740951, observedAt: "2026-11-29T22:20:53Z",
    status: "failed",
  });
  assert.equal((await relay(request(decimals))).status, 200);
});

test("oversized upstream responses are cancelled and their slots can be reused", async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(64 * 1024 + 1)); },
    cancel() { cancelled = true; },
  });
  let reads = 0;
  const relay = createContractReadRelay(async () => reads++ === 0
    ? new Response(stream, { headers: { "content-type": "application/json" } })
    : Response.json(providerResult()));
  assert.equal((await relay(request(decimals))).status, 502);
  assert.equal(cancelled, true);
  assert.equal((await relay(request(decimals))).status, 200);
});

test("concurrent input and provider body reads are bounded and client abort frees capacity", async () => {
  const started = Promise.withResolvers<void>();
  const fifthStarted = Promise.withResolvers<void>();
  let requests = 0;
  const relay = createContractReadRelay(async () => {
    requests++;
    if (requests === 4) started.resolve();
    if (requests === 5) fifthStarted.resolve();
    return new Response(new ReadableStream<Uint8Array>(), { headers: { "content-type": "application/json" } });
  });
  const clients = Array.from({ length: 5 }, () => new AbortController());
  const attempts = clients.slice(0, 4).map(client => relay(request(decimals, { signal: client.signal })));
  await started.promise;
  assert.equal((await relay(request(decimals))).status, 429);
  clients[0].abort();
  await attempts[0];
  const fifth = relay(request(decimals, { signal: clients[4].signal }));
  await fifthStarted.promise;
  for (const client of clients) client.abort();
  await Promise.all([...attempts, fifth]);
});

test("a sandbox history change aborts the exact read in flight", async () => {
  const epoch = new AbortController();
  const started = Promise.withResolvers<AbortSignal>();
  const relay = createContractReadRelay(async (_url, init) => {
    started.resolve(init!.signal!);
    return new Response(new ReadableStream<Uint8Array>(), { headers: { "content-type": "application/json" } });
  });
  const pending = relay(request(decimals), epoch.signal);
  const upstream = await started.promise;
  epoch.abort();
  assert.equal(upstream.aborted, true);
  assert.equal((await pending).status, 502);
});
