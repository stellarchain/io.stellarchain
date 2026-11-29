import { strict as assert } from "node:assert";
import { test } from "node:test";
import { globalTransferPath } from "../src/lib/global-transfer-records";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_LIVE_HEAD_CACHE_MS } from "../src/lib/request-control";

const operation = "282197038023131138", previousOperation = "282197038023131137";
const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const observed = { amount: "9007199254740993.0000001", asset_type: "native", created_at: "2026-11-27T19:11:07Z" };
const payment = (id: string) => ({
  ...observed, id, paging_token: id, source_account: account,
  transaction_hash: "a".repeat(64), type: "payment", transaction_successful: true,
});
const effect = (index: number) => ({
  ...observed, id: `${operation.padStart(19, "0")}-${String(index).padStart(10, "0")}`,
  paging_token: `${operation}-${index}`, account, type: "account_credited",
});
const wirePage = (records: unknown[]) => JSON.stringify({ _embedded: { records }, has_more: false, provider_note: "é" }, null, 2);
const request = (path: string) => new Request("http://localhost/api/horizon" + path);

for (const { feed, newer, older } of [
  { feed: "payments", newer: payment(operation), older: payment(previousOperation) },
  { feed: "effects", newer: effect(10), older: effect(9) },
] as const) {
  for (const { name, path, invalid, valid, ttl } of [
    {
      name: "head", path: globalTransferPath(feed, null)!,
      invalid: [older, newer], valid: [newer, older], ttl: ORION_LIVE_HEAD_CACHE_MS,
    },
    {
      name: "continuation", path: globalTransferPath(feed, newer.paging_token)!,
      invalid: [newer], valid: [older], ttl: 10000,
    },
  ]) {
    test(`global ${feed} ${name} can retry rejected ordering without altering the wire body`, async () => {
      let calls = 0, now = 1000;
      const broken = wirePage(invalid), healthy = wirePage(valid);
      const relay = createOrionRelay(async () => new Response(++calls === 1 ? broken : healthy, {
        headers: { "content-type": "application/hal+json", "latest-ledger": "65361580" },
      }), () => now);
      const read = async () => {
        const result = await relay(request(path), [feed]);
        assert.equal(result.status, 200);
        assert.equal(result.headers.get("content-type"), "application/hal+json");
        assert.equal(result.headers.get("latest-ledger"), "65361580");
        return result.text();
      };

      assert.equal(await read(), broken);
      now += 1000;
      assert.equal(await read(), healthy);
      assert.equal(calls, 2);
      now += ttl - 1;
      assert.equal(await read(), healthy);
      assert.equal(calls, 2);
      now++;
      assert.equal(await read(), healthy);
      assert.equal(calls, 3);
    });
  }
}

test("other supported global transfer query shapes retain generic relay caching", async () => {
  for (const [feed, query] of [
    ["payments", "limit=20&order=desc"],
    ["effects", "limit=50&order=asc"],
    ["payments", `limit=50&order=desc&cursor=0${operation}`],
    ["effects", `limit=50&order=desc&cursor=${operation}-0000000010`],
  ]) {
    let calls = 0;
    const relay = createOrionRelay(async () => Response.json({ calls: ++calls }), () => 1000);
    const read = async () => {
      const result = await relay(request(`/${feed}?${query}`), [feed]);
      assert.equal(result.status, 200);
      return result.json();
    };
    assert.deepEqual(await read(), { calls: 1 });
    assert.deepEqual(await read(), { calls: 1 });
    assert.equal(calls, 1);
  }
});
