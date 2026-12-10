import assert from "node:assert/strict";
import { test } from "node:test";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import {
  parsePoolStatistics,
  poolStatisticsPath,
  poolStatisticsRequest,
  poolStatisticsWindow,
  summarizePoolStatistics,
} from "../src/lib/pool-statistics";

const id = "ffffe478b19c0d27c19fecdf36b6b60fefc563e1806109a58b86b4138abd085a";
const assets = [
  "LIBRE:GAYCCWKECNGDRHYU3UTREBD2XLC3CUQN6FV22TKM4WCQER3IWR7TF5CY",
  "NFIUM:GD76B36XOOH432PICDIVEOD4RU7TEFJ5DZVA2C5MW5LKTSCARK45V3DB",
] as const;
const request = { id, from: "2026-11-27", to: "2026-11-28" };
const latest = "2026-11-29T22:24:03Z";
const amounts = (a: string, b: string) => [{ asset: assets[1], amount: b }, { asset: assets[0], amount: a }];
const unindexedDay = (date: string) => ({
  date,
  timestamp: `${date}T00:00:00Z`,
  paging_token: date,
  complete: false,
  provisional: false,
  reason: "unindexed_pool_history",
  swaps: null,
  trade_count: null,
  fees: null,
  fees_earned: null,
  volume: null,
  fees_usd: null,
  volume_usd: null,
  liquidity_usd: null,
  reserves: null,
});
const completedDay = (date: string) => ({
  ...unindexedDay(date),
  complete: true,
  reason: null,
  swaps: "9007199254740993",
  trade_count: "9007199254740993",
  fees: amounts("0.0000001", "1000000000000000.0000002"),
  fees_earned: amounts("0.0000001", "1000000000000000.0000002"),
  volume: amounts("1.0000000", "1000000000000010.0000003"),
  fees_usd: "1.00",
  liquidity_usd: "1000.00",
});

function page<T>(records: T[], complete = false) {
  const self = new URL(poolStatisticsPath(request), ORION_ORIGIN);
  self.searchParams.set("granularity", "1d");
  return {
    network: "public",
    liquidity_pool_id: id,
    pool_id: id,
    resolution: "1d",
    granularity: "1d",
    order: "asc",
    from: request.from,
    to: request.to,
    as_of: latest,
    has_more: false,
    coverage: { complete, reason: complete ? null : "unindexed_pool_history", source: "measured_pool_trades_and_operations" },
    price_reference: { source: "none", quote: "USD", pricing_window: "daily_or_live_spot" },
    _links: { self: { href: self.href }, liquidity_pool: { href: `${ORION_ORIGIN}/liquidity_pools/${id}` } },
    _embedded: { records },
  };
}

test("pool statistics requests bind one bounded inclusive window and exclude the open UTC day", () => {
  assert.deepEqual(poolStatisticsWindow(Date.parse(latest)), { from: "2026-10-30", to: "2026-11-28" });
  const url = new URL(poolStatisticsPath(request), ORION_ORIGIN);
  assert.deepEqual(poolStatisticsRequest(url), request);
  for (const suffix of ["&limit=1", "&cursor=2026-11-27", "&resolution=1h"]) {
    assert.equal(poolStatisticsRequest(new URL(url.href + suffix)), null);
  }
  assert.throws(() => poolStatisticsPath({ ...request, from: "2026-10-29" }));
  assert.throws(() => poolStatisticsPath({ ...request, to: "2026-11-31" }));
});

test("a real-shaped unindexed window preserves unknowns and the date scope", () => {
  const parsed = parsePoolStatistics(page([unindexedDay(request.from), unindexedDay(request.to)]), request);
  const result = summarizePoolStatistics(parsed, assets);
  assert.equal(result.confirmedDays, 0);
  assert.equal(result.days, 2);
  assert.equal(result.swaps, null);
  assert.equal(result.fees, null);
  assert.equal(result.volume, null);
  assert.equal(result.annualizedYieldPercent, null);
});

test("wrong pool, mismatched links, duplicate days, and mixed-in scope never pass admission", () => {
  const valid = page([unindexedDay(request.from), unindexedDay(request.to)]);
  for (const value of [
    { ...valid, pool_id: "a".repeat(64) },
    { ...valid, _links: { ...valid._links, self: { href: valid._links.self.href.replace(request.from, "2026-11-26") } } },
    { ...valid, coverage: { ...valid.coverage, source: "template" } },
    { ...valid, has_more: true },
    page([unindexedDay(request.to), unindexedDay(request.to)]),
    page([unindexedDay("2026-11-26"), unindexedDay(request.to)]),
    page([{ ...unindexedDay(request.from), timestamp: `${request.from}T09:00:00Z` }]),
    page([{ ...completedDay(request.from), trade_count: "1" }], true),
  ]) {
    assert.throws(() => parsePoolStatistics(value, request));
  }
});

test("exact amounts retain the two issuer-qualified pool units without requiring USD pricing", () => {
  const input = page([completedDay(request.from), completedDay(request.to)], true);
  const result = summarizePoolStatistics(parsePoolStatistics(input, request), assets);
  assert.equal(result.confirmedDays, 2);
  assert.equal(result.swaps, "18014398509481986");
  assert.deepEqual(result.fees, [
    { asset: assets[0], amount: "0.0000002" },
    { asset: assets[1], amount: "2000000000000000.0000004" },
  ]);
  assert.deepEqual(result.volume, [
    { asset: assets[0], amount: "2.0000000" },
    { asset: assets[1], amount: "2000000000000020.0000006" },
  ]);
  assert.equal(result.annualizedYieldPercent, null);
});

test("annualization demands a complete window, matching assets and a compatible daily pricing basis", () => {
  const a = completedDay(request.from), b = completedDay(request.to);
  const exact = { ...page([a, b], true), price_reference: { source: "orion_daily_vwap", quote: "USD", pricing_window: "daily" } };
  const summary = (value: unknown) => summarizePoolStatistics(parsePoolStatistics(value, request), assets);
  assert.equal(summary(exact).annualizedYieldPercent, "36.50");
  for (const records of [[a], [a, { ...b, provisional: true }], [a, { ...b, liquidity_usd: "0.00" }]]) {
    assert.equal(summary({ ...exact, _embedded: { records } }).annualizedYieldPercent, null);
  }
  assert.equal(summary({ ...exact, coverage: { ...exact.coverage, complete: false } }).annualizedYieldPercent, null);
  const other = [{ asset: "native", amount: "1.0000000" }, a.fees[0]];
  const wrongAsset = summary({ ...exact, _embedded: { records: [a, { ...b, fees: other, fees_earned: other }] } });
  assert.equal(wrongAsset.confirmedDays, 1);
  assert.equal(wrongAsset.swaps, null);
  assert.equal(wrongAsset.fees, null);
  assert.equal(wrongAsset.annualizedYieldPercent, null);
});

test("Orion's historical daily pricing produces yield from the completed daily USD rows", () => {
  const records = [request.from, request.to].map(date => ({
    ...completedDay(date), time_weighted_liquidity_usd: "2000.00",
  }));
  const price_reference = { source: "cex_daily_close+stablecoin_peg", quote: "USD", pricing_window: "historical_daily_only" };
  const exact = { ...page(records, true), price_reference };
  const summary = (value: unknown) => summarizePoolStatistics(parsePoolStatistics(value, request), assets);
  assert.equal(summary(exact).annualizedYieldPercent, "36.50");
  assert.equal(summary(exact).pricingSource, price_reference.source);
  assert.equal(summary({ ...exact, price_reference: { ...price_reference, pricing_window: "daily_or_live_spot" } }).annualizedYieldPercent, null);
  assert.equal(summary({ ...exact, _embedded: { records: [records[0], { ...records[1], liquidity_usd: null }] } }).annualizedYieldPercent, null);
});
