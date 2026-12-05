import assert from "node:assert/strict";
import { test } from "node:test";
import { marketHistoryWindowPath } from "../src/lib/market-detail";
import { createOrionEpochVerifier } from "../src/lib/network-epoch-relay";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_EPOCH_HEADER, ORION_EPOCH_QUERY } from "../src/lib/network-epoch";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { transactionDexPath } from "../src/lib/transaction-value";
import { UTC_DAY_MS } from "../src/lib/utc-day";

const passphrase = "Test SDF Network ; September 2015";
const older = { sequence: 128, hash: "a".repeat(64) };
const newer = { sequence: 2, hash: "b".repeat(64) };

test("sandbox history verifies the advertised ledger while the ascending archive is unavailable", async () => {
  const reads: string[] = [];
  let detail: unknown = older;
  let time = 0;
  const read = createOrionEpochVerifier({ origin: ORION_ORIGIN, networkPassphrase: passphrase }, async (url) => {
    const path = String(url).slice(ORION_ORIGIN.length);
    reads.push(path);
    if (path === "/") return Response.json({
      network_passphrase: passphrase, history_elder_ledger: older.sequence, history_latest_ledger: 10_000,
    });
    if (path === `/ledgers/${older.sequence}`) return Response.json(detail);
    if (path === "/ledgers?limit=1&order=asc") return Response.json({ detail: "Upstream archive unavailable" }, { status: 502 });
    assert.fail(`Unexpected verification request ${path}`);
  }, () => time);

  const first = await read();
  assert.equal(first?.token, `${older.sequence}.${older.hash}`);
  assert.deepEqual(reads, ["/", `/ledgers/${older.sequence}`]);
  assert.ok(first);

  detail = { ...older, sequence: older.sequence + 1 };
  time += 60_000;
  assert.equal(await read(), null);
  assert.equal(first.signal.aborted, true);
});

test("independent sandbox verifiers share a checkpoint across a moving retained boundary", async () => {
  const sequence = 65_536;
  let elder = 49_010;
  let tip = 70_000;
  let hash = older.hash;
  let time = 0;
  const reads: string[] = [];
  const newVerifier = () => createOrionEpochVerifier({ origin: ORION_ORIGIN, networkPassphrase: passphrase }, async (url) => {
    const path = String(url).slice(ORION_ORIGIN.length);
    reads.push(path);
    if (path === "/") return Response.json({
      network_passphrase: passphrase, history_elder_ledger: elder, history_latest_ledger: tip,
    });
    if (path === `/ledgers/${sequence}`) return Response.json({ sequence, hash });
    if (path === `/ledgers/${elder}`) return Response.json({ sequence: elder, hash });
    assert.fail(`Unexpected verification request ${path}`);
  }, () => time);

  const read = newVerifier();
  const original = await read();
  assert.ok(original);
  assert.equal(original.token, `${sequence}.${hash}`);

  elder += 20;
  tip += 20;
  time += 60_000;
  assert.equal(await read(), original);
  assert.equal((await newVerifier()())?.token, original.token);
  assert.deepEqual(reads, Array.from({ length: 3 }, () => ["/", `/ledgers/${sequence}`]).flat());

  hash = newer.hash;
  time += 60_000;
  const changed = await read();
  assert.equal(changed?.token, `${sequence}.${hash}`);
  assert.equal(original.signal.aborted, true);
});

function verifier() {
  let time = 0;
  let root = { network_passphrase: passphrase, history_elder_ledger: older.sequence, history_latest_ledger: 10_000 };
  let earliest = older;
  let anchor = older;
  let fail = false;
  const reads: string[] = [];
  const read = createOrionEpochVerifier({ origin: ORION_ORIGIN, networkPassphrase: passphrase }, async (url, init) => {
    assert.equal(init?.redirect, "manual");
    assert.equal(init.cache, "no-store");
    const path = String(url).slice(ORION_ORIGIN.length);
    reads.push(path);
    if (fail) return new Response(null, { status: 503 });
    if (path === "/") return Response.json(root);
    if (path === `/ledgers/${anchor.sequence}`) return Response.json(anchor);
    if (path === `/ledgers/${earliest.sequence}`) return Response.json(earliest);
    assert.fail(`Unexpected verification request ${path}`);
  }, () => time);
  return {
    read, reads,
    wait: () => { time += 60000; },
    fail: (value: boolean) => { fail = value; },
    changeRoot: (patch: Partial<typeof root>) => { root = { ...root, ...patch }; },
    changeOldest: (value: typeof older) => { earliest = value; },
    changeAnchor: (value: typeof older) => { anchor = value; },
  };
}

test("one network witness verifies the selected passphrase and is shared by concurrent readers", async () => {
  const gate = verifier();
  const [first, duplicate] = await Promise.all([gate.read(), gate.read()]);
  assert.ok(first);
  assert.equal(first.token, `${older.sequence}.${older.hash}`);
  assert.equal(duplicate, first);
  assert.equal(await gate.read(), first);
  assert.deepEqual(gate.reads, ["/", `/ledgers/${older.sequence}`]);

  const foreign = verifier();
  foreign.changeRoot({ network_passphrase: "wrong network" });
  assert.equal(await foreign.read(), null);
  assert.deepEqual(foreign.reads, ["/"]);
});

test("more retained history preserves a verified anchor and a changed anchor aborts the old scope", async () => {
  const gate = verifier();
  const first = await gate.read();
  assert.ok(first);
  gate.changeRoot({ history_elder_ledger: newer.sequence });
  gate.changeOldest(newer);
  gate.wait();
  assert.equal(await gate.read(), first);
  assert.deepEqual(gate.reads.slice(-2), ["/", "/ledgers/128"]);

  gate.changeAnchor({ ...older, hash: "c".repeat(64) });
  gate.wait();
  const next = await gate.read();
  assert.ok(next);
  assert.equal(next.token, `${newer.sequence}.${newer.hash}`);
  assert.equal(next.signal.aborted, false);
  assert.equal(first.signal.aborted, true);
});

test("a pruned anchor rotates conservatively and a missing witness admits no stale epoch", async () => {
  const gate = verifier();
  const first = await gate.read();
  assert.ok(first);
  const advanced = { sequence: 129, hash: "d".repeat(64) };
  gate.changeRoot({ history_elder_ledger: advanced.sequence });
  gate.changeOldest(advanced);
  gate.changeAnchor(advanced);
  gate.wait();
  const next = await gate.read();
  assert.ok(next);
  assert.equal(next.token, `${advanced.sequence}.${advanced.hash}`);
  assert.equal(first.signal.aborted, true);

  gate.fail(true);
  gate.wait();
  assert.equal(await gate.read(), null);
  assert.equal(next.signal.aborted, true);
  const readCount = gate.reads.length;
  assert.equal(await gate.read(), null);
  assert.equal(gate.reads.length, readCount);

  gate.fail(false);
  gate.wait();
  const recovered = await gate.read();
  assert.equal(recovered?.token, next.token);
  assert.equal(recovered?.signal.aborted, false);
});

test("relay JSON cache and in-flight reads cannot cross the verified history", async () => {
  const first = new AbortController();
  const second = new AbortController();
  let epoch = { token: `${older.sequence}.${older.hash}`, signal: first.signal };
  let releaseOld: () => void = () => {};
  const oldPending = new Promise<void>(resolve => { releaseOld = resolve; });
  let startedOld: () => void = () => {};
  const oldStarted = new Promise<void>(resolve => { startedOld = resolve; });
  let reads = 0;
  const relay = createOrionRelay(async () => {
    const observed = ++reads;
    if (observed === 2) {
      startedOld();
      await oldPending;
    }
    return Response.json({ observed });
  }, () => 0, undefined, async () => epoch);
  const read = (suffix = "", token = epoch.token) => relay(new Request(`https://example.test/api/orion/fee_stats${suffix}`, {
    headers: { [ORION_EPOCH_HEADER]: token },
  }), ["fee_stats"]);
  assert.deepEqual(await (await read()).json(), { observed: 1 });
  assert.deepEqual(await (await read()).json(), { observed: 1 });
  const previousEpoch = epoch.token;
  const held = read("?other=1");
  await oldStarted;

  first.abort();
  epoch = { token: `${newer.sequence}.${newer.hash}`, signal: second.signal };
  assert.equal((await read("", previousEpoch)).status, 409);
  assert.deepEqual(await (await read()).json(), { observed: 3 });
  assert.deepEqual(await (await read("?other=1")).json(), { observed: 4 });
  releaseOld();
  assert.equal((await held).status, 409);
});

test("relay stops old streams and keeps the local epoch query away from Orion", async () => {
  const scope = new AbortController();
  const token = `${older.sequence}.${older.hash}`;
  let upstreamSignal: AbortSignal | null | undefined;
  const relay = createOrionRelay(async (url, init) => {
    assert.equal(String(url), `${ORION_ORIGIN}/ledgers?cursor=now`);
    upstreamSignal = init?.signal;
    return new Response(new ReadableStream(), { headers: { "content-type": "text/event-stream" } });
  }, () => 0, undefined, async () => ({ token, signal: scope.signal }));
  const response = await relay(new Request(`https://example.test/api/orion/ledgers?cursor=now&${ORION_EPOCH_QUERY}=${token}`, {
    headers: { accept: "text/event-stream" },
  }), ["ledgers"]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get(ORION_EPOCH_HEADER), token);
  assert.equal(upstreamSignal?.aborted, false);
  scope.abort();
  assert.equal(upstreamSignal?.aborted, true);
  await response.body?.cancel();
});

test("sandbox streams require an exact epoch before forwarding a resume cursor", async () => {
  const scope = new AbortController();
  const token = `${older.sequence}.${older.hash}`;
  const previous = `${newer.sequence}.${newer.hash}`;
  const relay = createOrionRelay(async () => assert.fail("A stale or unscoped stream reached Orion"), () => 0, undefined, async () => ({ token, signal: scope.signal }));
  const path = ["accounts", "GA3QCE572ZMV6J2ACDM2YTBVFM3E6G6WQSUJDRFOP726XVIOLZK25ZD7", "operations"];
  for (const query of ["", `&${ORION_EPOCH_QUERY}=${previous}`]) {
    const response = await relay(new Request(`https://example.test/api/orion/${path.join("/")}?cursor=123${query}`, {
      headers: { accept: "text/event-stream", "last-event-id": "456" },
    }), path);
    assert.equal(response.status, 409);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("relay does not join an old flight after the same anchor is reverified", async () => {
  const first = new AbortController();
  const second = new AbortController();
  const token = `${older.sequence}.${older.hash}`;
  let scope = first.signal;
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  let reads = 0;
  const relay = createOrionRelay(async () => {
    if (++reads === 1) {
      started.resolve();
      await finish.promise;
      return Response.json({ result: "old" });
    }
    return Response.json({ result: "reverified" });
  }, () => 0, undefined, async () => ({ token, signal: scope }));
  const request = () => relay(new Request("https://example.test/api/orion/fee_stats"), ["fee_stats"]);
  const prior = request();
  await started.promise;
  try {
    first.abort();
    scope = second.signal;
    assert.deepEqual(await (await request()).json(), { result: "reverified" });
  } finally {
    finish.resolve();
  }
  assert.equal((await prior).status, 409);
  assert.equal(reads, 2);
});

test("sandbox quote admission validates the upstream URL and leases the result by epoch", async () => {
  const scope = new AbortController();
  const token = `${older.sequence}.${older.hash}`;
  const asset = "TST:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const day = Date.UTC(2026, 10, 12);
  const at = day + 12 * 60 * 60 * 1000;
  for (const { path, time } of [
    { path: marketHistoryWindowPath({ base: asset, counter: "native" }, day - UTC_DAY_MS, day, UTC_DAY_MS, { limit: 1, order: "desc" }), time: day - UTC_DAY_MS },
    { path: transactionDexPath(asset, at)!, time: at - 15 * 60 * 1000 },
  ]) {
    let reads = 0;
    const relay = createOrionRelay(async url => {
      reads++;
      return Response.json({
        _links: { self: { href: String(url) } },
        _embedded: { records: [{ timestamp: String(time), avg: "5", open: "5", high: "8", low: "5", close: "6", base_volume: "1", counter_volume: "6", trade_count: "2" }] },
      });
    }, () => at, undefined, async () => ({ token, signal: scope.signal }));
    const read = () => relay(new Request(`https://example.test/api/orion${path}`, { headers: { [ORION_EPOCH_HEADER]: token } }), ["trade_aggregations"]);
    const first = await read();
    const second = await read();
    assert.equal(first.status, 200);
    assert.equal(second.headers.get(ORION_EPOCH_HEADER), token);
    assert.equal(await first.text(), await second.text());
    assert.equal(reads, 1);
  }
});

test("relay admits neither JSON nor streams when sandbox history cannot be verified", async () => {
  const relay = createOrionRelay(async () => assert.fail("Unverified history contacted a data endpoint"), () => 0, undefined, async () => null);
  for (const accept of ["application/json", "text/event-stream"]) {
    const response = await relay(new Request("https://example.test/api/orion/ledgers", { headers: { accept } }), ["ledgers"]);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match((await response.json()).detail, /retained history/i);
  }
});
