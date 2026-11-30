import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const claimant = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const other = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const accountPath = "/claimable_balances?limit=50&order=desc&claimant=" + claimant;
const recordsPath = "/claimable_balances?limit=100&order=desc";
const asset = "USD:" + issuer;
const assetPath = recordsPath + "&asset=" + encodeURIComponent(asset);
const ledger = 65361580;

function balance(index: number) {
  const id = "00000000" + index.toString(16).padStart(64, "0");
  return {
    id, asset: "native", amount: "922337203685.4775807", paging_token: ledger + "-" + id,
    last_modified_ledger: ledger, last_modified_time: "2026-11-07T23:25:42Z", sponsor: claimant,
    claimants: [{ destination: claimant, predicate: { future_condition: ["raw", 0, false] } }],
  };
}

const page = (rows: unknown[]) => JSON.stringify({
  _embedded: { records: rows }, has_more: false, source_extension: "untouched",
}, null, 2) + "\n";
const reply = (text: string) => new Response(text, { headers: { "content-type": "application/json" } });
const request = (path: string) => new Request("https://explorer.invalid/api/horizon" + path);
const collection = ["claimable_balances"];

for (const { title, path, rejected, admitted } of [
  { title: "null Records row", path: recordsPath, rejected: null, admitted: balance(4) },
  { title: "terminal Records row", path: recordsPath, rejected: { ...balance(4), state: "claimed" }, admitted: balance(4) },
  {
    title: "claimant row newer than its snapshot", path: accountPath,
    rejected: { ...balance(4), state: "open", snapshot: { through_ledger: ledger - 1 } },
    admitted: { ...balance(4), state: "open", snapshot: { through_ledger: String(ledger) } },
  },
  {
    title: "foreign Account claimant", path: accountPath,
    rejected: { ...balance(4), claimants: [{ ...balance(4).claimants[0], destination: other }] },
    admitted: { ...balance(4), sponsor: null, last_modified_time: null },
  },
  {
    title: "foreign Records asset issuer", path: assetPath,
    rejected: { ...balance(4), asset: "USD:" + claimant },
    admitted: { ...balance(4), asset },
  },
]) {
  test(`claimable relay returns a ${title} without leasing it and retains corrected bytes`, async () => {
    const first = page([rejected]), corrected = page([admitted]);
    let calls = 0;
    const relay = createOrionRelay(async input => {
      const target = new URL(String(input));
      assert.equal(target.origin, ORION_ORIGIN);
      assert.equal(target.pathname, "/claimable_balances");
      assert.deepEqual([...target.searchParams].sort(), [...new URL(path, ORION_ORIGIN).searchParams].sort());
      return reply(++calls === 1 ? first : corrected);
    }, () => 10_000);
    const read = () => relay(request(path), collection);

    const invalid = await read();
    assert.equal(invalid.status, 200);
    assert.equal(await invalid.text(), first);
    assert.equal(await (await read()).text(), corrected);
    assert.equal(await (await read()).text(), corrected);
    assert.equal(calls, 2);
  });
}

test("claimable relay shares an opaque cursor flight without leasing the completed page", async () => {
  const cursor = "older + archive / cursor?";
  const path = accountPath + "&cursor=" + encodeURIComponent(cursor);
  const pending = Promise.withResolvers<void>();
  const first = page([balance(4)]), replacement = page([balance(3)]);
  let calls = 0;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).searchParams.get("cursor"), cursor);
    if (++calls !== 1) return reply(replacement);
    await pending.promise;
    return reply(first);
  }, () => 10_000);
  const read = () => relay(request(path), collection);
  const together = Promise.all([read(), read()]);
  pending.resolve();
  for (const response of await together) assert.equal(await response.text(), first);
  assert.equal(calls, 1);
  assert.equal(await (await read()).text(), replacement);
  assert.equal(calls, 2);
});

test("the scoped claimable rules leave a different collection request on the existing relay path", async () => {
  const body = page([null]);
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return reply(body); }, () => 10_000);
  const path = "/claimable_balances?limit=10&order=asc";
  for (let read = 0; read < 2; read++) {
    assert.equal(await (await relay(request(path), collection)).text(), body);
  }
  assert.equal(calls, 1);
});
