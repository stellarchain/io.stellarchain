import { strict as assert } from "node:assert";
import { test } from "node:test";
import { claimableSampleRequest, parseClaimableSamplePage, readClaimableSample } from "../src/lib/claimable-sample";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { createOrionRelay } from "../src/lib/orion-relay";

const samplePath = "/claimable_balances?limit=200&order=desc";

function balance(number: number, ledger: number) {
  const id = "00000000" + number.toString(16).padStart(64, "0");
  return {
    id, paging_token: `${ledger}-${id}`, asset: "native", amount: "1.0000001",
    sponsor: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
    last_modified_ledger: ledger, last_modified_time: "2026-11-07T23:25:42Z",
    claimants: [{ destination: "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4", predicate: { unconditional: true } }],
  };
}

function page(records: unknown[], next?: string) {
  return { _embedded: { records }, _links: next ? { next: { href: next } } : {} };
}

test("the claimable sample binds its exact descending ledger and balance IDs", () => {
  const newer = balance(2, 65361580), older = balance(1, 65361580);
  const path = samplePath + "&cursor=" + older.paging_token;
  const source = { ...page([newer, older], path), has_more: true };
  assert.deepEqual(claimableSampleRequest(new URL(path, ORION_ORIGIN)), { cursor: older.paging_token });
  assert.equal(claimableSampleRequest(new URL(path + "&order=desc", ORION_ORIGIN)), null);
  assert.equal(claimableSampleRequest(new URL("/claimable_balances?limit=100&order=desc", ORION_ORIGIN)), null);
  assert.deepEqual(parseClaimableSamplePage(source, null), { records: [newer, older], next: older.paging_token });
  assert.throws(() => parseClaimableSamplePage(source, newer.paging_token), /sample could not be verified/);
  assert.throws(() => parseClaimableSamplePage({ ...source, _embedded: { records: [older, newer] } }, null), /sample could not be verified/);
  assert.throws(() => parseClaimableSamplePage(page([newer], path), null), /sample could not be verified/);
  assert.throws(() => parseClaimableSamplePage(page([newer], "https://example.invalid" + path), null), /sample could not be verified/);
});

test("the claimable sample rejects a balance repeated across different ledger positions", async () => {
  const newer = balance(4, 65361580), tail = balance(3, 65361580);
  const replayed = balance(4, 65361579);
  const next = samplePath + "&cursor=" + tail.paging_token;
  const paths: string[] = [];
  await assert.rejects(readClaimableSample(async (path, decode) => {
    paths.push(path);
    return decode(path === samplePath ? { ...page([newer, tail], next), has_more: true } : page([replayed]));
  }, {}), /sample could not be verified/);
  assert.deepEqual(paths, [samplePath, next]);
});

test("the claimable sample requires observed sponsors and modification times", () => {
  const row = balance(1, 65361580);
  for (const partial of [{ sponsor: undefined }, { sponsor: "" }, { last_modified_time: undefined }]) {
    assert.throws(() => parseClaimableSamplePage(page([{ ...row, ...partial }]), null), /sample could not be verified/);
  }
});

test("the relay rereads a rejected claimable sample head and leases the corrected bytes", async () => {
  const exact = balance(1, 65361580);
  const invalid = page([{ ...exact, paging_token: balance(2, 65361580).paging_token }]);
  const corrected = page([exact]);
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(++calls === 1 ? invalid : corrected));
  const request = new Request("http://localhost/api/horizon" + samplePath);
  const read = () => relay(request, ["claimable_balances"]);

  assert.deepEqual(await (await read()).json(), invalid);
  assert.deepEqual(await (await read()).json(), corrected);
  assert.deepEqual(await (await read()).json(), corrected);
  assert.equal(calls, 2);
});

test("the relay shares in-flight claimable sample slices without leasing a completed continuation", async () => {
  const start = balance(2, 65361580).paging_token;
  const original = page([balance(1, 65361580)]);
  const corrected = page([balance(1, 65361579)]);
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(++calls === 1 ? original : corrected));
  const request = new Request("http://localhost/api/horizon" + samplePath + "&cursor=" + start);
  const read = () => relay(request, ["claimable_balances"]);

  const initial = await Promise.all([read(), read()]);
  for (const result of initial) assert.deepEqual(await result.json(), original);
  assert.equal(calls, 1);
  assert.deepEqual(await (await read()).json(), corrected);
  assert.equal(calls, 2);
});
