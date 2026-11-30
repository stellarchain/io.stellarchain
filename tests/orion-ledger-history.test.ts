import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hash, xdr } from "@stellar/stellar-sdk/base";
import { ORION_EPOCH_HEADER } from "../src/lib/network-epoch";
import { ORION_ORIGIN, EXPLORER_NETWORK } from "../src/lib/orion-origin.mjs";
import { createOrionRelay } from "../src/lib/orion-relay";

interface Fixture { sequence: number; closed_at: string; header_xdr: string }
const fixtures = JSON.parse(readFileSync(new URL("./fixtures/ledger-headers.json", import.meta.url), "utf8")).records as Fixture[];
const [newer, older] = fixtures.slice(0, 2).map(record => {
  const header = xdr.LedgerHeader.fromXDR(record.header_xdr, "base64");
  const digest = Buffer.from(hash(header.toXDR()));
  return {
    rest: { ...record, hash: digest.toString("hex"), total_coins: "100.0000000", successful_transaction_count: 0,
      failed_transaction_count: 0, operation_count: 0, base_fee_in_stroops: 100, base_reserve_in_stroops: 100, protocol_version: 30 },
    rpc: { sequence: record.sequence, hash: digest.toString("hex"), ledgerCloseTime: String(Date.parse(record.closed_at) / 1000),
      headerXdr: new xdr.LedgerHeaderHistoryEntry({ hash: digest, header, ext: xdr.LedgerHeaderHistoryEntryExt.v0() }).toXDR("base64") },
  };
});
const transactionHash = "c".repeat(64);
const memberHeader = xdr.LedgerHeader.fromXDR(newer.rest.header_xdr, "base64");
const pair = new xdr.TransactionResultPair({
  transactionHash,
  result: new xdr.TransactionResult({
    feeCharged: BigInt(100),
    result: xdr.TransactionResultResult.txFailed([xdr.OperationResult.opBadAuth()]),
    ext: xdr.TransactionResultExt.v0(),
  }),
});
const memberHeaderWithResults = new xdr.LedgerHeader({
  ...memberHeader,
  txSetResultHash: hash(new xdr.TransactionResultSet({ results: [pair] }).toXDR()),
});
const memberDigest = Buffer.from(hash(memberHeaderWithResults.toXDR()));
const memberHistory = new xdr.LedgerHeaderHistoryEntry({
  hash: memberDigest, header: memberHeaderWithResults, ext: xdr.LedgerHeaderHistoryEntryExt.v0(),
});
const memberMeta = xdr.LedgerCloseMeta.v0(new xdr.LedgerCloseMetaV0({
  ledgerHeader: memberHistory,
  txSet: new xdr.TransactionSet({ previousLedgerHash: memberHeader.previousLedgerHash, txs: [] }),
  txProcessing: [new xdr.TransactionResultMeta({
    result: pair, feeProcessing: [], txApplyProcessing: xdr.TransactionMeta.operations([]),
  })],
  upgradesProcessing: [],
  scpInfo: [],
})).toXDR("base64");
const witnessed = {
  rest: { ...newer.rest, hash: memberDigest.toString("hex"), header_xdr: memberHeaderWithResults.toXDR("base64") },
  rpc: { ...newer.rpc, hash: memberDigest.toString("hex"), headerXdr: memberHistory.toXDR("base64"), metadataXdr: memberMeta },
};
const witnessedToid = (BigInt(newer.rest.sequence) << BigInt(32)) + BigInt(4096);
const future = { ...newer.rest, closed_at: new Date(Date.parse(newer.rest.closed_at) + 100_000).toISOString() };

type RpcEvent = { method: string; params?: { startLedger: number; pagination: { limit: number } } };
type RpcLedger = typeof newer.rpc & { metadataXdr?: string };

function setup(readRest: (path: string) => unknown, retainedRows: RpcLedger[] = [older.rpc, newer.rpc]) {
  const controller = new AbortController();
  const epoch = { token: `2.${"a".repeat(64)}`, signal: controller.signal };
  let retained = true;
  let passphrase: string = EXPLORER_NETWORK.networkPassphrase;
  const rpc: RpcEvent[] = [], rest: string[] = [];
  const relay = createOrionRelay(async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, ORION_ORIGIN);
    assert.equal(init?.redirect, "manual");
    if (url.pathname === "/rpc") {
      const request = JSON.parse(String(init?.body)) as RpcEvent;
      rpc.push(request);
      assert.equal(init?.method, "POST");
      if (request.method === "getNetwork") {
        return Response.json({ jsonrpc: "2.0", id: 1, result: { passphrase } });
      }
      assert.equal(request.method, "getLedgers");
      assert.ok(request.params);
      const { startLedger, pagination } = request.params;
      return Response.json(retained ? { jsonrpc: "2.0", id: 1, result: {
        ledgers: retainedRows.filter(row => row.sequence >= startLedger).slice(0, pagination.limit),
        latestLedger: newer.rpc.sequence, oldestLedger: older.rpc.sequence,
      } } : { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "outside retained history" } });
    }
    const path = url.pathname + url.search;
    rest.push(path);
    return Response.json(readRest(path));
  }, () => 0, undefined, async () => epoch);
  const read = (path: string) => relay(new Request("http://localhost/api/horizon" + path),
    path.split("?")[0].slice(1).split("/"));
  return { read, rpc, rest, epoch, expire: () => { retained = false; }, swapRpcNetwork: () => { passphrase = "foreign network"; } };
}

test("rejects a conflicting ledger without caching it under the verified sandbox epoch", async () => {
  const path = `/ledgers/${newer.rest.sequence}`;
  const harness = setup(() => harness.rest.length === 1 ? { ...newer.rest, hash: older.rest.hash } : newer.rest);
  const conflict = await harness.read(path);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.headers.get(ORION_EPOCH_HEADER), harness.epoch.token);
  assert.equal((await conflict.json()).code, "orion_ledger_conflict");
  assert.equal(conflict.headers.get("cache-control"), "no-store");
  assert.deepEqual(await (await harness.read(path)).json(), newer.rest);
  assert.deepEqual(await (await harness.read(path)).json(), newer.rest);
  assert.equal(harness.rest.length, 2);
  assert.equal(harness.rpc.filter(row => row.method === "getNetwork").length, 1);
});

test("admits a ledger list only when each returned record matches one bounded RPC batch", async () => {
  const harness = setup(() => ({ _embedded: { records: [newer.rest, older.rest] } }));
  assert.equal((await harness.read("/ledgers?order=desc&limit=2")).status, 200);
  assert.deepEqual(harness.rpc.at(-1), { jsonrpc: "2.0", id: 1, method: "getLedgers",
    params: { startLedger: older.rest.sequence, pagination: { limit: 2 } } });
  const conflict = setup(() => ({ _embedded: { records: [future, older.rest] } }));
  assert.equal((await conflict.read("/ledgers?order=desc&limit=2")).status, 409);
});

test("reports missing RPC retention or a foreign RPC passphrase explicitly", async () => {
  const harness = setup(() => newer.rest);
  const path = `/ledgers/${newer.rest.sequence}`;
  harness.expire();
  const unavailable = await harness.read(path);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, "orion_ledger_unverified");
  const foreign = setup(() => newer.rest);
  foreign.swapRpcNetwork();
  assert.equal((await foreign.read(path)).status, 409);
});

test("withholds a timestamp result that closes after the cutoff at header precision", async () => {
  const harness = setup(() => ({ _embedded: { records: [newer.rest] } }));
  const cutoff = new Date(Date.parse(newer.rest.closed_at) + 200).toISOString();
  assert.equal((await harness.read(`/ledgers?order=desc&limit=1&closed_at_lte=${cutoff}`)).status, 409);
});

test("withholds even empty ledger subcollections whose parent is from a different chain", async () => {
  const harness = setup(path => path.startsWith(`/ledgers/${newer.rest.sequence}/`)
    ? { _embedded: { records: [] } } : { ...newer.rest, hash: older.rest.hash });
  assert.equal((await harness.read(`/ledgers/${newer.rest.sequence}/transactions?limit=50&order=desc&include_failed=true`)).status, 409);
});

test("a date result must be bracketed by the next close on the same chain", async () => {
  const harness = setup(() => ({ _embedded: { records: [older.rest] } }));
  const beforeSuccessor = new Date(Date.parse(newer.rest.closed_at) + 200).toISOString();
  const afterSuccessor = new Date(Date.parse(newer.rest.closed_at) + 900).toISOString();
  const at = (cutoff: string) => harness.read(`/ledgers?order=desc&limit=1&closed_at_lte=${cutoff}`);
  assert.equal((await at(beforeSuccessor)).status, 200);
  assert.equal((await at(afterSuccessor)).status, 409);

  const wrongNetwork = setup(() => ({ network: "public", _embedded: { records: [older.rest] } }));
  assert.equal((await wrongNetwork.read(`/ledgers?order=desc&limit=1&closed_at_lte=${beforeSuccessor}`)).status, 409);
});

test("ledger transactions and operations agree with the committed result set and TOID", async () => {
  const sequence = witnessed.rest.sequence;
  const transactionPath = `/ledgers/${sequence}/transactions?limit=50&order=desc&include_failed=true`;
  const operationPath = `/ledgers/${sequence}/operations?limit=50&order=desc&include_failed=true`;
  const row = { ledger: sequence, paging_token: String(witnessedToid), hash: transactionHash, created_at: witnessed.rest.closed_at };
  const operation = { id: String(witnessedToid + BigInt(1)), transaction_hash: transactionHash, created_at: witnessed.rest.closed_at };
  let rows: unknown[] = [row];
  const harness = setup(path => path.includes("?") ? { _embedded: { records: rows } } : witnessed.rest, [older.rpc, witnessed.rpc]);
  assert.equal((await harness.read(transactionPath)).status, 200);
  rows = [operation];
  assert.equal((await harness.read(operationPath)).status, 200);
  rows = [{ ...operation, transaction_hash: "f".repeat(64) }];
  assert.equal((await harness.read(operationPath + "&cursor=1")).status, 409);
  rows = [{}];
  assert.equal((await harness.read(operationPath + "&cursor=2")).status, 409);
  rows = [{ ...operation, id: String(witnessedToid + BigInt(2)) }];
  assert.equal((await harness.read(operationPath + "&cursor=3")).status, 409);

  const unsignedResult = setup(path => path.includes("?") ? { _embedded: { records: [row] } } : witnessed.rest,
    [older.rpc, { ...witnessed.rpc, metadataXdr: undefined }]);
  assert.equal((await unsignedResult.read(transactionPath)).status, 503);
});
