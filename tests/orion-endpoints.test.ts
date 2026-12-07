import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LEASE_MS, leaseMs, ORION_ENDPOINTS, orionEndpoint, UNSUPPORTED_PATH, type OrionEndpoint } from "../src/lib/orion-endpoints";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { createOrionRelay } from "../src/lib/orion-relay";

const account = "GCPLNANLXTV2G6NPIRDPOLM5NAO5XH2IPYQBZCTTAKPNV4IRTU5X5B4S";
const hash = "c659a0976266d2a5a38b1ed792c3e58871a831753ee8e37680e9c1edc7e02676";
const segments = (shape: string) => shape ? shape.split("/") : [];
/** A path of the shape, with a plausible identifier wherever one goes. */
const sample = (endpoint: OrionEndpoint) => segments(endpoint.path).filter(part => part !== "**").map(part => part === "*" ? hash : part);
const read = (path: string[], query = "", streaming = false) =>
  ({ url: new URL(`${ORION_ORIGIN}/${path.join("/")}${query}`), path, streaming, operationParent: false });

// --- The table describes each endpoint once

test("no two rows describe the same path", () => {
  const overlap = (a: string[], b: string[]) => {
    const openA = a.at(-1) === "**", openB = b.at(-1) === "**";
    const fixedA = openA ? a.slice(0, -1) : a, fixedB = openB ? b.slice(0, -1) : b;
    // A closed shape describes paths of exactly its length; one with a remainder, any path at least as long as its start.
    if (!openA && (openB ? fixedA.length < fixedB.length : fixedA.length !== fixedB.length)) return false;
    if (!openB && openA && fixedB.length < fixedA.length) return false;
    const shared = Math.min(fixedA.length, fixedB.length);
    return Array.from({ length: shared }, (_, at) => at).every(at => fixedA[at] === "*" || fixedB[at] === "*" || fixedA[at] === fixedB[at]);
  };
  assert.equal(overlap(["a", "*"], ["a", "b"]), true);
  assert.equal(overlap(["a", "**"], ["a", "b", "c"]), true);
  assert.equal(overlap(["a", "**"], ["a"]), true);
  assert.equal(overlap(["a", "b", "**"], ["a"]), false);
  assert.equal(overlap([], ["a", "**"]), false);
  assert.equal(overlap(["a", "*"], ["a", "*", "c"]), false);
  const shapes = ORION_ENDPOINTS.map(endpoint => segments(endpoint.path));
  shapes.forEach((shape, at) => shapes.slice(at + 1).forEach(other => {
    assert.equal(overlap(shape, other), false, `${shape.join("/")} and ${other.join("/")} can both describe one path`);
  }));
  assert.equal(new Set(ORION_ENDPOINTS.map(endpoint => endpoint.path)).size, ORION_ENDPOINTS.length);
});

test("a shape is literal segments, single identifiers and at most a final remainder", () => {
  for (const { path } of ORION_ENDPOINTS) {
    const parts = segments(path);
    assert.ok(parts.length <= 5, path);
    parts.forEach((part, at) => {
      if (part === "**") assert.equal(at, parts.length - 1, `${path}: a remainder ends the shape`);
      else assert.match(part, /^(?:\*|[a-z0-9_]+)$/, path);
    });
    assert.notEqual(parts[0], "*", `${path}: a shape starts at a named collection`);
  }
});

test("each row is found by a path of its shape, and by no other", () => {
  for (const endpoint of ORION_ENDPOINTS) assert.equal(orionEndpoint(sample(endpoint)), endpoint, endpoint.path);
  assert.equal(orionEndpoint(["transactions", hash])?.path, "transactions/*");
  assert.equal(orionEndpoint(["transactions", hash, "operations"])?.path, "transactions/*/operations");
  assert.equal(orionEndpoint(["assets", "USDC-" + account, "holders", "distribution"])?.path, "assets/*/holders/distribution");
  assert.equal(orionEndpoint(["statistics"])?.path, "statistics/**");
  assert.equal(orionEndpoint(["statistics", "markets", "vwap"])?.path, "statistics/**");
  assert.equal(orionEndpoint([])?.path, "");
});

// --- What the relay serves at all

test("a read under an allowed collection without a row of its own is passed through as current state", () => {
  for (const path of [["fee_stats"], ["accounts", account, "offers"], ["contracts", "C".repeat(56), "data"], ["markets", "x", "y", "z", "w"]]) {
    const endpoint = orionEndpoint(path);
    assert.equal(endpoint?.path, "**", path.join("/"));
    assert.equal(endpoint?.changes, "state");
    assert.equal(endpoint?.plan, undefined, "nothing decodes it");
  }
});

test("a path outside the allowed collections has no description, and the relay refuses it", async () => {
  const refused = [
    ["friendbot"], ["network"], ["network", "peers"], ["network", "validators"], ["watch"], ["watch", "rules"],
    ["prices"], ["prices", "cex"], ["prices", "cex", "history"], ["prices", "dex", "latest"],
    ["payments", "1"], ["effects", "1"], ["accounts", account, "a", "b", "c", "d"],
    ["accounts", "has space"], ["accounts", "dot.dot"], ["accounts", ""], ["accounts", "a".repeat(129)],
  ];
  for (const path of refused) assert.equal(orionEndpoint(path), undefined, path.join("/"));
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return Response.json({}); }, () => 0, undefined, null, null);
  for (const path of [["friendbot"], ["network", "peers"], ["prices", "cex", "history"]]) {
    const response = await relay(new Request(`https://explorer.test/api/orion/${path.join("/")}`), path);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { detail: UNSUPPORTED_PATH });
  }
  assert.equal(calls, 0, "Orion is not asked");
});

// --- How long a copy may be served

test("the change class sets the lease: closed records longest, the newest records until the next ledger", () => {
  assert.deepEqual(LEASE_MS, { immutable: 300_000, aggregate: 60_000, ledger: 2_000, state: 10_000 });
  const lease = (path: string[], query = "") => leaseMs(orionEndpoint(path)!, new URL(`${ORION_ORIGIN}/${path.join("/")}${query}`));
  for (const path of [["transactions", hash], ["ledgers", "65874302"], ["operations", "282928019983888385"]]) {
    assert.equal(lease(path), 300_000, path.join("/"));
  }
  for (const path of [["prices", "cex", "latest"], ["prices", "cex", "candles"], ["statistics", "markets", "vwap"]]) {
    assert.equal(lease(path, "?limit=32&order=desc"), 60_000, `${path.join("/")}: newest-first changes nothing for an aggregate`);
  }
  for (const path of [["transactions"], ["ledgers"], ["operations"], ["markets", "liquidity"]]) {
    assert.equal(lease(path, "?cursor=1&order=asc"), 2_000, path.join("/"));
  }
  assert.equal(lease(["accounts", account]), 10_000);
  assert.equal(lease(["fee_stats"]), 10_000);
  assert.equal(lease([]), 10_000);
});

test("current state read newest-first without a cursor is a list's head, and follows the ledger", () => {
  const lease = (query: string) => leaseMs(orionEndpoint(["accounts", account, "payments"])!, new URL(`${ORION_ORIGIN}/accounts/${account}/payments${query}`));
  assert.equal(lease("?limit=50&order=desc"), 2_000);
  assert.equal(lease("?limit=50&order=desc&cursor=123"), 10_000, "a later page is not the head");
  assert.equal(lease("?limit=50&order=asc"), 10_000);
  assert.equal(lease(""), 10_000);
  assert.equal(leaseMs(orionEndpoint(["payments"])!, new URL(`${ORION_ORIGIN}/payments?limit=50&order=desc`)), 2_000);
});

// --- Which endpoints may refuse a request

test("a guarded endpoint refuses a stream and a query it does not know, before anything is read", async () => {
  const guarded = ORION_ENDPOINTS.filter(endpoint => endpoint.guarded);
  assert.deepEqual(guarded.map(endpoint => endpoint.path).sort(), [
    "contracts/*/flows", "effects", "markets/liquidity", "network/quorum", "network/soroban_settings", "network/upgrades",
    "network/validators/participation", "payments", "watch/changes",
  ]);
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return Response.json({}); }, () => 0, undefined, null, null);
  for (const endpoint of guarded) {
    const path = sample(endpoint);
    assert.ok((await endpoint.plan!(read(path, "", true)))?.refuse, `${endpoint.path} refuses a stream`);
    assert.ok((await endpoint.plan!(read(path, "?unknown=1")))?.refuse, `${endpoint.path} refuses an unknown query`);
    for (const init of [{ headers: { accept: "text/event-stream" } }, {}]) {
      const response = await relay(new Request(`https://explorer.test/api/orion/${path.join("/")}?unknown=1`, init), path);
      assert.equal(response.status, 400, endpoint.path);
    }
  }
  assert.equal(calls, 0, "Orion is not asked");
});

test("no other endpoint refuses anything: its plan only judges an answer", async () => {
  for (const endpoint of ORION_ENDPOINTS.filter(endpoint => !endpoint.guarded && endpoint.plan)) {
    const path = sample(endpoint);
    for (const query of ["", "?unknown=1", "?limit=50&order=desc", "?limit=200&order=asc&cursor=1"]) {
      for (const streaming of [false, true]) {
        const plan = await endpoint.plan!(read(path, query, streaming));
        assert.equal(plan?.refuse, undefined, `${endpoint.path}${query}`);
      }
    }
  }
});

test("only the newest transactions and ledgers retry a failed head, and only contract changes are bound to a history", () => {
  assert.deepEqual(ORION_ENDPOINTS.filter(endpoint => endpoint.retriesHead).map(endpoint => endpoint.path), ["transactions", "ledgers"]);
  assert.deepEqual(ORION_ENDPOINTS.filter(endpoint => endpoint.epochBound).map(endpoint => endpoint.path), ["watch/changes"]);
  assert.deepEqual(ORION_ENDPOINTS.filter(endpoint => endpoint.leaseUpTo).map(endpoint => [endpoint.path, endpoint.leaseUpTo]),
    [["prices/cex/latest", 3_000_000], ["prices/cex/candles", 3_000_000]]);
});

// --- The recorded responses, row by row

interface Recording { name: string; path: string; file: string; status: number; type: string }
const wire = new URL("./fixtures/wire/", import.meta.url);
const recordings = (JSON.parse(readFileSync(new URL("index.json", wire), "utf8")) as { samples: Recording[] }).samples
  .filter(recording => recording.status === 200 && !recording.type.startsWith("text/event-stream"));
const planned = async (recording: Recording) => {
  const url = new URL(recording.path, ORION_ORIGIN);
  url.searchParams.sort();
  const path = url.pathname.split("/").filter(Boolean);
  const endpoint = orionEndpoint(path);
  return { endpoint, url, plan: await endpoint?.plan?.({ url, path, streaming: false, operationParent: false }) };
};

test("every recorded read has a row, except the one endpoint that is passed through", async () => {
  const unlisted: string[] = [];
  for (const recording of recordings) {
    const { endpoint } = await planned(recording);
    assert.ok(endpoint, `${recording.name} is served`);
    if (endpoint.path === "**") unlisted.push(recording.name);
  }
  assert.deepEqual(unlisted, ["fee-stats"]);
});

test("the recorded reads that are leased without a decoder are known by name", async () => {
  const undecoded: string[] = [];
  for (const recording of recordings) {
    const { plan } = await planned(recording);
    assert.equal(plan?.refuse, undefined, `${recording.name} is a request the explorer sends`);
    if (!plan?.admit) undecoded.push(recording.name);
  }
  // A new name here is an answer every reader receives for its whole lease without anything having read it.
  assert.deepEqual(undecoded.sort(), ["fee-stats", "markets-page", "trade-aggregations"]);
});

test("a recorded answer is admitted by its row, and a reduced one carries only the fields its row keeps", async () => {
  for (const recording of recordings) {
    const { endpoint, plan } = await planned(recording);
    if (!plan?.admit) continue;
    const body = readFileSync(new URL(recording.file, wire), "utf8");
    assert.notEqual(plan.admit(JSON.parse(body), Date.now()), "reject", `${recording.name} is not withheld`);
    const reduced = plan.reduced?.();
    if (reduced === undefined) continue;
    assert.ok(endpoint!.keeps, `${recording.name}: a row that reduces its answer says what it keeps`);
    const rows = (JSON.parse(reduced) as { _embedded: { records: Record<string, unknown>[] } })._embedded.records;
    assert.ok(rows.length > 0, recording.name);
    for (const row of rows) {
      for (const field of Object.keys(row)) assert.ok(endpoint!.keeps!.includes(field), `${recording.name} keeps ${field}`);
    }
    assert.ok(reduced.length < body.length / 5, `${recording.name} is served as rows, not records`);
  }
});

test("the rows that keep fewer fields than Orion sends are the transaction lists", () => {
  assert.deepEqual(ORION_ENDPOINTS.filter(endpoint => endpoint.keeps).map(endpoint => endpoint.path), ["transactions", "ledgers/*/transactions"]);
  for (const endpoint of ORION_ENDPOINTS.filter(endpoint => endpoint.keeps)) {
    assert.deepEqual([...endpoint.keeps!], [
      "id", "paging_token", "hash", "ledger", "successful", "source_account", "fee_charged", "operation_count", "created_at", "memo_type", "memo",
    ]);
  }
});
