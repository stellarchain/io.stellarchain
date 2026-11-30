import { strict as assert } from "node:assert";
import { test } from "node:test";
import { marketLiquidityPath, marketLiquidityRequest, parseMarketLiquidity } from "../src/lib/market-liquidity-read";
import { marketLiquidityPair, marketLiquidityReadTime, marketLiquidityWire, marketLiquidityWirePath, marketLiquidityWireWithCompletedCapture } from "./fixtures/market-liquidity";

const read = (value: unknown, startedAt = marketLiquidityReadTime) => parseMarketLiquidity(value, marketLiquidityPair, startedAt);

test("the request preserves the exact issuer and direction and admits only canonical classic pairs", () => {
  assert.equal(marketLiquidityPath(marketLiquidityPair), marketLiquidityWirePath);
  assert.deepEqual(marketLiquidityRequest(new URL(marketLiquidityWirePath, "https://pubnet.stellarchain.io")), marketLiquidityPair);
  assert.throws(() => marketLiquidityPath({ ...marketLiquidityPair, base: "XLM" }));
  assert.throws(() => marketLiquidityPath({ ...marketLiquidityPair, counter: marketLiquidityPair.counter.toLowerCase() }));
});

test("24 completed UTC slots leave a provider's current hour out and distinguish unreported slots", () => {
  const page = marketLiquidityWireWithCompletedCapture(), window = read(page);
  assert.equal(window.quote, "USDC");
  assert.equal(window.through, "2026-11-30T15:00:00.000Z");
  assert.equal(window.hours.length, 24);
  assert.deepEqual(window.hours[0], { start: "2026-11-29T15:00:00.000Z", state: "not reported" });
  assert.deepEqual(window.hours[1], { start: "2026-11-29T16:00:00.000Z", state: "missing" });
  assert.deepEqual(window.hours[23], { start: "2026-11-30T14:00:00.000Z", state: "measured", complete: true, capture: "2026-11-30T14:20:14Z", ledger: 65753180,
    bid: "0.1220943", ask: "0.1222480", midpoint: "0.1221712", spreadBps: "12.5807", bidDepth: "116862.3012640", askDepth: "72463.5639367" });
  const after = read(page, Date.parse("2026-11-30T16:00:00Z"));
  assert.equal(after.hours[0].state, "missing");
  assert.equal(after.hours.at(-1)?.capture, "2026-11-30T15:20:14Z");
  assert.throws(() => read(page, Date.parse("2026-11-30T14:59:59Z")), /invalid hourly/);
  assert.throws(() => read(page, Date.parse("2026-11-30T17:00:00Z")), /invalid hourly/);
});

test("one-sided captures retain the reported best price without asserting a spread or depth", () => {
  const page = marketLiquidityWire();
  const rows = page._embedded.records;
  const oneSided = { ...rows[22], captured_at: "2026-11-30T14:20:14Z", captured_ledger: 65753180, reason: "one_sided_book",
    best_bid: "0.1220943", best_bid_r: { n: "1220943", d: "10000000" } };
  const withCapture = (capture: unknown) => ({ ...page, _embedded: { records: [...rows.slice(0, 22), capture, rows[23]] },
    coverage: { ...page.coverage, unusable_hours: 1, missing_hours: 22 } });
  const { hours } = read(withCapture(oneSided));
  assert.deepEqual(hours[23], { start: "2026-11-30T14:00:00.000Z", state: "unusable", capture: "2026-11-30T14:20:14Z", ledger: 65753180,
    bid: "0.1220943", ask: undefined });
  assert.throws(() => read(withCapture({ ...oneSided, spread_bps: 0 })), /invalid hourly/);
});

test("wrong issuer, orientation, hour order and contradictory sampled arithmetic fail together", () => {
  const page = marketLiquidityWire();
  const { records } = page._embedded;
  const last = records[23];
  const withRows = (rows: unknown[]) => ({ ...page, _embedded: { records: rows } });
  const withLast = (patch: object) => withRows([...records.slice(0, -1), { ...last, ...patch }]);
  for (const invalid of [
    { ...page, quote_asset: { ...page.quote_asset, asset_issuer: "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4" } },
    { ...page, price_orientation: "base_per_quote" },
    { ...page, _links: { self: { href: "https://unapproved.example" + marketLiquidityWirePath } } },
    { ...page, coverage: { ...page.coverage, measured_hours: 24 } },
    withRows([records[1], records[0], ...records.slice(2)]),
    withLast({ captured_ledger: 65753182 }),
    withLast({ captured_at: "2026-11-30T16:00:00Z" }),
    withLast({ midpoint_r: { n: "3", d: "20" } }),
    withLast({ bid_levels_in_2pct: 0 }),
    withLast({ ask_levels_in_2pct: 0 }),
    withLast({ total_depth_2pct_quote: "189325.8652008" }),
    withLast({ spread_bps: 12.5808 }),
  ]) assert.throws(() => read(invalid), /invalid hourly/);
});
