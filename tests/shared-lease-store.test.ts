import { test } from "node:test";
import assert from "node:assert/strict";
import { createOrionRelay } from "../src/lib/orion-relay";
import { workersLeaseStore, type Lease, type LeaseStore } from "../src/lib/shared-lease-store";

// The Workers Cache API, reduced to what the store uses.
function fakeCache() {
  const held = new Map<string, Response>();
  return {
    held,
    match: async (request: string) => held.get(request)?.clone(),
    put: async (request: string, response: Response) => { held.set(request, response); },
  };
}
const ORIGIN = "https://explorer.example.org";
const lease = (expires: number, extra: Partial<Lease> = {}): Lease => ({
  body: '{"hash":"abc","fee_charged":"9007199254740993"}',
  status: 200,
  headers: { "content-type": "application/json", "latest-ledger": "65361580", "x-orion-read-started-at": "1000" },
  expires,
  ...extra,
});

test("a lease written by one isolate is read back by another with its exact bytes, headers and expiry", async () => {
  const cache = fakeCache();
  await workersLeaseStore(cache, "build-1")!.put(ORIGIN, "https://orion/transactions/abc", lease(301_000), 1_000);
  const read = await workersLeaseStore(cache, "build-1")!.get(ORIGIN, "https://orion/transactions/abc", 100_000);
  assert.deepEqual(read, lease(301_000));
  const [[address, stored]] = [...cache.held];
  assert.ok(address.startsWith(`${ORIGIN}/__orion-lease/build-1?key=`));
  assert.equal(stored.headers.get("cache-control"), "public, max-age=300");
});

test("an expired lease, another key and another build's lease are all misses", async () => {
  const cache = fakeCache();
  const store = workersLeaseStore(cache, "build-1")!;
  await store.put(ORIGIN, "key", lease(301_000), 1_000);
  assert.equal(await store.get(ORIGIN, "key", 301_000), null, "a lease ends at its expiry");
  assert.equal(await store.get(ORIGIN, "other", 2_000), null);
  assert.equal(await workersLeaseStore(cache, "build-2")!.get(ORIGIN, "key", 2_000), null, "a deployment never reads what older code admitted");
  assert.notEqual(await store.get(ORIGIN, "key", 300_999), null);
});

test("only a successful read with at least a second left is written", async () => {
  const cache = fakeCache();
  const store = workersLeaseStore(cache, "build-1")!;
  await store.put(ORIGIN, "short", lease(1_999), 1_000);
  await store.put(ORIGIN, "failed", lease(301_000, { status: 502 }), 1_000);
  await store.put(ORIGIN, "limited", lease(301_000, { status: 429 }), 1_000);
  assert.equal(cache.held.size, 0);
});

test("where the platform has no shared cache there is no store", () => {
  assert.equal(workersLeaseStore(undefined, "build-1"), null);
});

// --- The relay with a store: what another isolate may and may not reuse.

const hash = "d".repeat(64);
const path = ["transactions", hash];
const transaction = JSON.stringify({
  id: hash, hash, paging_token: "1", successful: true, ledger: 5, created_at: "2026-01-01T00:00:00Z",
  source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", fee_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  fee_charged: "100", max_fee: "100", operation_count: 1, envelope_xdr: "AAAA", result_xdr: "AAAA", fee_meta_xdr: "AAAA",
  memo_type: "none", signatures: ["AAAA"], source_account_sequence: "1",
});
const read = (relay: ReturnType<typeof createOrionRelay>, at = path) =>
  relay(new Request(`${ORIGIN}/api/orion/${at.join("/")}`), at);

function isolates(store: LeaseStore | null, respond: () => Response) {
  let now = 10_000, calls = 0;
  const upstream = async () => { calls++; return respond(); };
  const make = () => createOrionRelay(upstream, () => now, undefined, null, store);
  return { make, calls: () => calls, advance: (ms: number) => { now += ms; } };
}

test("a second isolate serves a leased record from the store without asking Orion, for the remaining lease", async () => {
  const world = isolates(workersLeaseStore(fakeCache(), "build-1"), () => new Response(transaction, { headers: { "content-type": "application/hal+json", "latest-ledger": "77" } }));
  const first = await read(world.make());
  if (first.status !== 200) return assert.fail(`fixture was not admitted: ${first.status} ${await first.text()}`);
  assert.equal(first.headers.get("cache-control"), "public, max-age=300");
  const bytes = await first.text();
  world.advance(120_000);

  const second = await read(world.make());
  assert.equal(second.status, 200);
  assert.equal(await second.text(), bytes);
  assert.equal(second.headers.get("cache-control"), "public, max-age=180");
  assert.equal(second.headers.get("latest-ledger"), "77");
  assert.equal(second.headers.get("x-orion-read-started-at"), first.headers.get("x-orion-read-started-at"), "the read keeps its observation time");
  assert.equal(world.calls(), 1);

  world.advance(180_000);
  assert.equal((await read(world.make())).status, 200);
  assert.equal(world.calls(), 2, "an expired lease is read from Orion again");
});

test("failures are never shared: each isolate asks Orion for itself", async () => {
  const cache = fakeCache();
  const world = isolates(workersLeaseStore(cache, "build-1"), () => Response.json({ detail: "gone" }, { status: 404 }));
  assert.equal((await read(world.make())).status, 404);
  assert.equal((await read(world.make())).status, 404);
  assert.equal(world.calls(), 2);
  assert.equal(cache.held.size, 0);
});

test("a store that fails to read or write never fails the read", async () => {
  const broken: LeaseStore = {
    get: async () => { throw new Error("cache unavailable"); },
    put: async () => { throw new Error("cache unavailable"); },
  };
  const world = isolates(broken, () => new Response(transaction, { headers: { "content-type": "application/json" } }));
  const relay = world.make();
  assert.equal((await read(relay)).status, 200);
  assert.equal((await read(relay)).status, 200);
  assert.equal(world.calls(), 1, "this isolate's own memory still holds the lease");
});

test("a sandbox read is bound to its network epoch and never enters or leaves the store", async () => {
  const cache = fakeCache();
  const store = workersLeaseStore(cache, "build-1")!;
  // A lease another isolate wrote before the sandbox was reset.
  await store.put(ORIGIN, `https://pubnet.stellarchain.io/statistics`, lease(900_000, { body: '{"records":["before reset"]}' }), 10_000);
  const stored = cache.held.size;
  const epoch = { token: `2.${"a".repeat(64)}`, signal: new AbortController().signal };
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return Response.json({ records: [] }); }, () => 10_000, undefined, async () => epoch, store);
  const response = await read(relay, ["statistics"]);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { records: [] });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(calls, 1);
  assert.equal(cache.held.size, stored, "nothing was written for the sandbox read");
});
