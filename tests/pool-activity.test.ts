import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrionRelay } from "../src/lib/orion-relay";
import { parsePoolActivityPage, poolActivityPath, poolActivityRequest } from "../src/lib/pool-activity";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const pool = "a".repeat(64);
const path = `/liquidity_pools/${pool}/operations`;
const query = "limit=10&order=desc";

function row(id: string, type = "liquidity_pool_deposit") {
  return {
    id, paging_token: id, type,
    source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
    transaction_hash: "1".repeat(64), transaction_successful: true,
    created_at: "2026-11-07T23:25:42Z",
  };
}

test("Pool Activity binds direct reserve changes and keeps reported routed operations", () => {
  const head = row("281277472639975427", "path_payment_strict_send");
  const direct = row("281277472639975425", "liquidity_pool_withdraw");
  const page = (records: unknown[]) => ({ _embedded: { records } });
  const origin = poolActivityPath(pool);
  const exact = { ...direct, liquidity_pool_id: pool.toUpperCase() };
  assert.deepEqual(parsePoolActivityPage(page([head, exact]), origin)._embedded.records, [head, exact]);
  for (const bad of [direct, { ...direct, liquidity_pool_id: "b".repeat(64) }, null]) {
    assert.throws(() => parsePoolActivityPage(page([head, bad]), origin), /pool activity page could not be verified/i);
  }
});

test("Pool Activity admits matching source links and strictly descending decimal cursors", () => {
  const origin = poolActivityPath(pool);
  const first = row("281277472639975427", "path_payment_strict_send");
  const last = row("281277472639975425", "path_payment_strict_receive");
  const next = `${origin}&cursor=${last.id}`;
  const valid = {
    _embedded: { records: [first, last] },
    _links: { self: { href: `${ORION_ORIGIN}${origin}&cursor=` }, next: { href: next } },
    coverage: { complete: false },
  };
  assert.deepEqual(poolActivityRequest(new URL(next, ORION_ORIGIN)), { id: pool, cursor: last.id });
  assert.equal(poolActivityRequest(new URL(next + "&cursor=" + last.id, ORION_ORIGIN)), null);
  assert.deepEqual(parsePoolActivityPage(valid, origin).coverage, valid.coverage);
  assert.throws(() => parsePoolActivityPage({ ...valid, _embedded: { records: [last, first] } }, origin), /could not be verified/);
  assert.throws(() => parsePoolActivityPage({ ...valid, _links: { next: { href: next.replace(pool, "b".repeat(64)) } } }, origin), /could not be verified/);
  assert.throws(() => parsePoolActivityPage({ ...valid, _links: {} }, next), /could not be verified/);
  assert.throws(() => parsePoolActivityPage({ ...valid, _links: { self: { href: next } } }, origin), /could not be verified/);
});

test("pool activity relay leaves a contradictory page open for immediate retry", async () => {
  const operation = row("281277472639975425");
  const result = (liquidity_pool_id: string) => ({ _embedded: { records: [{ ...operation, liquidity_pool_id }] }, has_more: false });
  const invalid = result("b".repeat(64));
  const valid = result(pool);
  let count = 0;
  const relay = createOrionRelay(async () => Response.json(++count === 1 ? invalid : valid));
  const request = new Request(`http://localhost/api/horizon${path}?${query}`);
  const parts = path.slice(1).split("/");

  assert.deepEqual(await (await relay(request, parts)).json(), invalid);
  assert.deepEqual(await (await relay(request, parts)).json(), valid);
  assert.deepEqual(await (await relay(request, parts)).json(), valid);
  assert.equal(count, 2);
});
