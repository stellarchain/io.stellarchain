import { test } from "node:test";
import assert from "node:assert/strict";
import { marketTrend, marketTrendChange, marketTrendGap, marketTrendWindow } from "../src/lib/asset-markets";
import { marketIdentity } from "../src/lib/market-identity";
import { marketHistoryWindowPath, parseMarketHistory } from "../src/lib/market-detail";
import { createQueuedReadCache } from "../src/lib/read-queue";

const DAY = 86400000;
const identity = marketIdentity("USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", "XLM");
const window = marketTrendWindow(Date.UTC(2026, 11, 7, 13)), path = marketHistoryWindowPath(identity, window.from, window.to);
const bucket = (daysBeforeEnd: number, avg: string) => ({
  timestamp: String(window.to - daysBeforeEnd * DAY), avg, open: avg, high: avg, low: avg, close: avg,
  base_volume: "1.0000000", counter_volume: "1.0000000", trade_count: "1",
});
const response = (records: unknown[], coverage?: Record<string, unknown>) => ({ _embedded: { records }, ...(coverage ? { coverage } : {}) });

test("a window Orion reports complete is final, and its missing days had no trades", () => {
  const trend = marketTrend(parseMarketHistory(response([bucket(7, "0.10"), bucket(1, "0.12")], { complete: true, missing_buckets_semantics: "no_trades" }), path));
  assert.equal(trend.complete, true);
  assert.deepEqual(trend.points, [0.1, null, null, null, null, null, 0.12]);
  assert.equal(marketTrendChange(trend.points)!.toFixed(2), "20.00");
  assert.equal(marketTrendGap(marketTrend({ points: [{ value: 0.1 }], complete: true })), "Fewer than two days with classic trades");
});

test("a window Orion reports incomplete is not final, and its gaps are not called days without trades", () => {
  const trend = marketTrend(parseMarketHistory(response([bucket(1, "0.12")], { complete: false, missing_buckets_semantics: "no_trades" }), path));
  assert.equal(trend.complete, false);
  assert.deepEqual(trend.points, [null, null, null, null, null, null, 0.12]);
  assert.equal(marketTrendGap(trend), "7-day history is incomplete");
  assert.doesNotMatch(marketTrendGap(trend), /trades/);
});

test("a window without a coverage statement is treated as incomplete, never assumed complete", () => {
  for (const coverage of [undefined, {}, { venues: ["sdex"] }]) {
    const trend = marketTrend(parseMarketHistory(response([], coverage), path));
    assert.equal(trend.complete, false);
    assert.deepEqual(trend.points, Array(7).fill(null));
    assert.equal(marketTrendGap(trend), "7-day history is incomplete");
  }
});

test("a complete window with no trades at all is a real empty week", () => {
  const trend = marketTrend(parseMarketHistory(response([], { complete: true }), path));
  assert.deepEqual([trend.complete, trend.points.length], [true, 7]);
  assert.equal(marketTrendGap(trend), "Fewer than two days with classic trades");
});

test("a complete trend is kept, while an incomplete one is read again after a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 7, 13) });
  const acquire = createQueuedReadCache<{ complete: boolean; reads: number }>(trend => (trend.complete ? Infinity : 60000));
  let reads = 0;
  const read = async (key: string, complete: boolean) => {
    const handle = acquire(key, async () => ({ complete, reads: ++reads }));
    try { return await handle.read; } finally { handle.release(); }
  };

  assert.deepEqual(await read("/final", true), { complete: true, reads: 1 });
  assert.deepEqual(await read("/partial", false), { complete: false, reads: 2 });
  // Within the minute both answers are reused, so a row scrolling back does not press the provider.
  t.mock.timers.tick(59999);
  assert.equal((await read("/final", true)).reads, 1);
  assert.equal((await read("/partial", false)).reads, 2);
  // After it, only the incomplete window is read again; the read that completes it then becomes final.
  t.mock.timers.tick(1);
  assert.equal((await read("/final", true)).reads, 1);
  assert.deepEqual(await read("/partial", true), { complete: true, reads: 3 });
  t.mock.timers.tick(24 * 3600000);
  assert.equal((await read("/final", true)).reads, 1);
  assert.equal((await read("/partial", false)).reads, 3);
});

test("a failed trend read is never cached as an answer", async () => {
  const acquire = createQueuedReadCache<{ complete: boolean }>(trend => (trend.complete ? Infinity : 60000));
  const failed = acquire("/pair", async () => { throw Error("Orion is unavailable."); });
  await assert.rejects(failed.read, /unavailable/);
  failed.release();
  const retried = acquire("/pair", async () => ({ complete: true }));
  assert.deepEqual(await retried.read, { complete: true });
  retried.release();
});
