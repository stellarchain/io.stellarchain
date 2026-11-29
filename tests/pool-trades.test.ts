import assert from "node:assert/strict";
import test from "node:test";
import { nextRecordPath } from "../src/lib/infinite-records";
import { parsePoolTrades, poolTradesPath, validatePoolTradeContinuation } from "../src/lib/pool-trades";

const pool = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const base = "native", counter = `USDC:${issuer}`;
const path = poolTradesPath(pool);
const execution = {
  id: "282312589822808065-1", paging_token: "282312589822808065-1",
  ledger_close_time: "2026-11-29T08:33:20Z", trade_type: "liquidity_pool",
  base_liquidity_pool_id: pool, base_asset_type: "native", base_amount: "0.0099558",
  counter_asset_type: "credit_alphanum4", counter_asset_code: "USDC", counter_asset_issuer: issuer,
  counter_amount: "0.0012132", base_is_seller: true, price: { n: "674", d: "5531" },
  _links: { operation: { href: "/operations/282312589822808065" } },
};
const secondLeg = {
  ...execution, id: "282312589822808065-2", paging_token: "282312589822808065-2",
  base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer, base_amount: "0.0012132",
  counter_asset_code: "SHH", counter_amount: "0.0001309", price: { n: "1309", d: "12132" },
};
const parse = (record: unknown) => parsePoolTrades({ _embedded: { records: [record] } }, pool, base, counter)._embedded.records[0].execution;

test("pool executions require the exact pool, reserve assets and supporting evidence", () => {
  assert.deepEqual(parse(execution), {
    id: execution.id, operation: "282312589822808065", closedAt: execution.ledger_close_time,
    baseAmount: "0.0099558", counterAmount: "0.0012132", price: { n: "674", d: "5531" },
  });
  assert.equal(parse(secondLeg), null);
  assert.equal(parse({ ...execution, base_liquidity_pool_id: "a".repeat(64) }), null);
  assert.equal(parse({ ...execution, counter_liquidity_pool_id: "a".repeat(64) }), null);
  assert.equal(parse({ ...execution, base_liquidity_pool_id: undefined }), null);
  assert.equal(parse({ ...execution, trade_type: "orderbook" }), null);
  assert.equal(parse({ ...execution, counter_asset_issuer: "GAYCCWKECNGDRHYU3UTREBD2XLC3CUQN6FV22TKM4WCQER3IWR7TF5CY" }), null);
  assert.equal(parse({ ...execution, price: { n: "1", d: "10" } }), null);
  assert.equal(parse({ ...execution, base_amount: "0.00995580" }), null);
  assert.equal(parse({ ...execution, _links: { operation: { href: "/operations/1" } } }), null);
});

test("reversed reserve execution preserves amount digits and reciprocates the exact price", () => {
  assert.deepEqual(parse({
    ...execution, base_liquidity_pool_id: undefined, counter_liquidity_pool_id: pool,
    base_asset_type: "credit_alphanum4", base_asset_code: "USDC", base_asset_issuer: issuer,
    counter_asset_type: "native", counter_asset_code: undefined, counter_asset_issuer: undefined,
    base_amount: "0.0012132", counter_amount: "0.0099558", price: { n: "5531", d: "674" },
  }), parse(execution));
});

test("pagination uses the final source cursor even when its execution is withheld", () => {
  const coverage = { complete: false, retained_from: "2025-09-24T00:00:00Z" };
  const href = `https://pubnet.stellarchain.io${path}&cursor=${secondLeg.paging_token}`;
  const payload = { coverage, _embedded: { records: [execution, secondLeg] }, _links: { next: { href } } };
  const page = parsePoolTrades(payload, pool, base, counter);
  assert.deepEqual(page.coverage, coverage);
  assert.equal(page._embedded.records.at(-1)?.execution, null);
  assert.equal(nextRecordPath(path, page), `${path}&cursor=${secondLeg.paging_token}`);
  assert.equal(nextRecordPath(path, parsePoolTrades({ ...payload, has_more: false }, pool, base, counter)), null);
  assert.throws(() => parsePoolTrades({ ...payload, _links: { next: { href: href.replace(pool, "a".repeat(64)) } } }, pool, base, counter), /invalid pool trade continuation/);
  assert.throws(() => parsePoolTrades({ ...payload, _links: { next: { href: href.replace(secondLeg.paging_token, execution.paging_token) } } }, pool, base, counter), /invalid pool trade continuation/);
  assert.throws(() => validatePoolTradeContinuation(page, page), /pool trade continuation/);
});

const op = "282312589822808065";
const olderOp = "282312589822808064";
const trade = (leg: string, operation = op) => ({
  ...execution, id: `${operation}-${leg}`, paging_token: `${operation}-${leg}`,
  _links: { operation: { href: `/operations/${operation}` } },
});
const tradePage = (...records: unknown[]) => parsePoolTrades({ _embedded: { records }, coverage: { complete: true } }, pool, base, counter);

test("Orion pool pages descend by exact operation ID and ascend by numeric position within each operation", () => {
  const page = tradePage(trade("2"), trade("10"), trade("0", olderOp));
  assert.deepEqual(page._embedded.records.map(row => row.paging_token), [`${op}-2`, `${op}-10`, `${olderOp}-0`]);
  for (const records of [[trade("10"), trade("2")], [trade("2"), trade("2")], [trade("2"), trade("02")], [trade("0", olderOp), trade("1")]]) {
    assert.throws(() => tradePage(...records), /pool trade cursor order/);
  }
});

test("a pool page cannot claim more trades without a source cursor", () => {
  const empty = { _embedded: { records: [] } };
  assert.throws(() => parsePoolTrades({ ...empty, has_more: true }, pool, base, counter), /invalid pool trade window/);
  assert.deepEqual(parsePoolTrades(empty, pool, base, counter)._embedded.records, []);
  assert.deepEqual(parsePoolTrades({ ...empty, has_more: false }, pool, base, counter)._embedded.records, []);
});

test("a conflicting execution ID leaves its exact source cursor available", () => {
  const paging_token = `${op}-8`;
  const page = tradePage({ ...trade("0"), paging_token });
  assert.deepEqual(page._embedded.records, [{ paging_token, execution: null }]);
});

test("a pool continuation must follow the loaded operation and position even with a fresh terminal row", () => {
  const loaded = tradePage(trade("0"), secondLeg);
  assert.equal(loaded._embedded.records[1].execution, null);
  for (const leg of ["0", "1", "2", "02"]) {
    assert.throws(() => validatePoolTradeContinuation(loaded, tradePage(trade(leg), trade("0", olderOp))), /non-advancing pool trade continuation/);
  }
  assert.doesNotThrow(() => validatePoolTradeContinuation(loaded, tradePage(trade("3"), trade("0", olderOp))));
  assert.doesNotThrow(() => validatePoolTradeContinuation(loaded, tradePage(trade("0", olderOp))));
});


test("pool evidence retains exact compatible cursor and offset spellings", () => {
  const variant = { ...execution, paging_token: execution.paging_token.replace(/-1$/, "-01"), ledger_close_time: "2026-11-29T10:33:20.0000100+02:00" };
  const page = tradePage(variant);
  assert.equal(page._embedded.records[0].paging_token, variant.paging_token);
  assert.equal(page._embedded.records[0].execution?.id, execution.id);
  assert.equal(page._embedded.records[0].execution?.closedAt, variant.ledger_close_time);
});

test("pool trade pages retain a coherent cursor when execution time cannot be verified", () => {
  const page = tradePage({ ...execution, ledger_close_time: "2026-02-30T00:00:00Z" });
  assert.deepEqual(page._embedded.records, [{ paging_token: execution.paging_token, execution: null }]);
});


test("pool pair and venue evidence preserve compatible optional fields and raw omitted cursors", () => {
  assert.equal(parse({ ...execution, base_asset_code: "BRDG", base_asset_issuer: issuer }), null);
  const unknownPool = { ...execution, base_liquidity_pool_id: undefined };
  assert.deepEqual(tradePage(unknownPool)._embedded.records, [{ paging_token: execution.paging_token, execution: null }]);
  const classic = { ...execution, base_asset_code: "", base_asset_issuer: "", counter_asset_type: "credit_alphanum12" };
  assert.deepEqual(parse(classic), parse(execution));
});
