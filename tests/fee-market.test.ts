import assert from "node:assert/strict";
import { test } from "node:test";
import { FEE_LEVELS, FEE_PRESSURE, FEE_STATS_MAX_AGE_MS, feePressure, feeShare, feeStatsAsOf, feeStatsFailed, feeStatsRead, groupDigits, readFeeMarket, suggestFees, type FeeMarket } from "../src/lib/fee-market";

const flat = (fee: string): Record<string, string> => Object.fromEntries([...FEE_LEVELS, "mode"].map((level) => [level, fee]));
// A response shaped like Orion's: most transactions at the base fee, a long upper tail.
const published = {
  last_ledger: "65704117",
  last_ledger_base_fee: "100",
  ledger_capacity_usage: "0.45",
  fee_charged: { ...flat("100"), p90: "5056", p95: "8610", p99: "20011", max: "747340" } as Record<string, unknown>,
  max_fee: { min: "100", mode: "101", p10: "101", p20: "101", p30: "1000", p40: "11000", p50: "20001", p60: "21009", p70: "100000", p80: "250005", p90: "1000000", p95: "2000001", p99: "41000001", max: "77770000" },
};
const market = (overrides: Partial<FeeMarket> = {}): FeeMarket => ({ ...readFeeMarket(published), ...overrides });

test("a published response reads as exact strings and a capacity share", () => {
  const read = readFeeMarket(published);
  assert.equal(read.lastLedger, "65704117");
  assert.equal(read.baseFee, "100");
  assert.equal(read.capacity, 0.45);
  assert.equal(read.charged?.p99, "20011");
  assert.equal(read.charged?.mode, "100");
  assert.equal(read.bid?.p50, "20001");
  assert.equal(read.bid?.max, "77770000");
});

test("fees beyond floating-point precision stay exact and leading zeros are dropped", () => {
  const read = readFeeMarket({ ...published, last_ledger_base_fee: "000100", fee_charged: { ...flat("100"), p99: "9007199254740993", max: "9223372036854775807" } });
  assert.equal(read.baseFee, "100");
  assert.equal(read.charged?.p99, "9007199254740993");
  assert.equal(read.charged?.max, "9223372036854775807");
});

test("a ladder with a missing, malformed or descending step is unavailable, and the other side is kept", () => {
  const withoutMedian = Object.fromEntries(Object.entries(published.fee_charged).filter(([level]) => level !== "p50"));
  for (const broken of [withoutMedian, { ...published.fee_charged, p50: "1e3" }, { ...published.fee_charged, p50: "-100" }, { ...published.fee_charged, p50: "12345678901234567890" }, { ...published.fee_charged, p50: 100.5 }, { ...published.fee_charged, p90: "50" }, null, "100", []]) {
    const read = readFeeMarket({ ...published, fee_charged: broken });
    assert.equal(read.charged, null);
    assert.equal(read.bid?.p50, "20001");
  }
});

test("a mode outside the ladder's own range makes the ladder unavailable", () => {
  assert.equal(readFeeMarket({ ...published, fee_charged: { ...published.fee_charged, mode: "99" } }).charged, null);
  assert.equal(readFeeMarket({ ...published, fee_charged: { ...published.fee_charged, mode: "747341" } }).charged, null);
  assert.equal(readFeeMarket({ ...published, fee_charged: { ...published.fee_charged, mode: "747340" } }).charged?.mode, "747340");
});

test("capacity is the reported share or unavailable, never a guessed zero", () => {
  for (const [value, expected] of [["0", 0], [-0, 0], ["0.831", 0.831], ["1", 1], ["1.2", 1.2], [0.3, 0.3]] as const) {
    assert.equal(readFeeMarket({ ...published, ledger_capacity_usage: value }).capacity, expected);
  }
  const unavailable = [undefined, null, "", " ", false, [], "full", "0x1", "1e-1", "-0.2", -0.1, "NaN", "Infinity", Number.NaN, Number.POSITIVE_INFINITY, 1e307];
  for (const value of unavailable) {
    assert.equal(readFeeMarket({ ...published, ledger_capacity_usage: value }).capacity, null, String(value));
  }
});

test("anything that is not a response object reads as wholly unavailable", () => {
  for (const value of [null, undefined, "fee_stats", 7, [published]]) assert.deepEqual(readFeeMarket(value), { lastLedger: null, baseFee: null, capacity: null, charged: null, bid: null });
});

test("pressure is unknown when neither capacity nor a comparison with the base fee is published", () => {
  assert.equal(feePressure(market({ capacity: null, charged: null })), null);
  assert.equal(feePressure(market({ capacity: null, baseFee: null })), null);
});

test("ledgers with room and a median at the base fee are calm", () => {
  assert.deepEqual(feePressure(market()), { level: "calm", detail: "Recent ledgers used 45% of their limit; the median fee charged is the base fee of 100 stroops." });
  assert.deepEqual(feePressure(market({ charged: null })), { level: "calm", detail: "Recent ledgers used 45% of their limit." });
  assert.deepEqual(feePressure(market({ capacity: null })), { level: "calm", detail: "The median fee charged is the base fee of 100 stroops." });
});

test("the busy and full thresholds are inclusive", () => {
  assert.equal(feePressure(market({ capacity: FEE_PRESSURE.busy - 0.001 }))?.level, "calm");
  assert.equal(feePressure(market({ capacity: FEE_PRESSURE.busy }))?.level, "busy");
  assert.equal(feePressure(market({ capacity: FEE_PRESSURE.full - 0.001 }))?.level, "busy");
  assert.equal(feePressure(market({ capacity: FEE_PRESSURE.full }))?.level, "full");
  assert.equal(feePressure(market({ capacity: 1.2 }))?.level, "full");
});

test("a median above the base fee reads as elevated, above busy and below full", () => {
  const above = readFeeMarket({ ...published, fee_charged: { ...flat("100"), p50: "250", p60: "250", p70: "250", p80: "250", p90: "5056", p95: "8610", p99: "20011", max: "747340" } }).charged;
  assert.deepEqual(feePressure(market({ charged: above })), { level: "elevated", detail: "The median fee charged, 250 stroops, is above the base fee of 100. Recent ledgers used 45% of their limit." });
  assert.equal(feePressure(market({ charged: above, capacity: 0.8 }))?.level, "elevated");
  assert.equal(feePressure(market({ charged: above, capacity: null }))?.detail, "The median fee charged, 250 stroops, is above the base fee of 100.");
  assert.equal(feePressure(market({ charged: above, capacity: 0.97 }))?.level, "full");
});

test("a suggestion is the higher of the base fee and the charged percentile for its urgency", () => {
  assert.deepEqual(suggestFees(market()), [
    { id: "economy", label: "Economy", level: "p50", stroops: "100", atBase: true },
    { id: "standard", label: "Standard", level: "p90", stroops: "5056", atBase: false },
    { id: "urgent", label: "Urgent", level: "p99", stroops: "20011", atBase: false },
  ]);
});

test("a percentile below the base fee never suggests less than the base fee", () => {
  const suggestions = suggestFees(market({ baseFee: "10000" }))!;
  assert.deepEqual(suggestions.map((item) => [item.stroops, item.atBase]), [["10000", true], ["10000", true], ["20011", false]]);
});

test("suggestions need both the base fee and the charged ladder, and stay exact for large fees", () => {
  assert.equal(suggestFees(market({ baseFee: null })), null);
  assert.equal(suggestFees(market({ charged: null })), null);
  const large = readFeeMarket({ ...published, fee_charged: { ...flat("100"), p99: "9007199254740993", max: "9007199254740993" } });
  assert.equal(suggestFees(large)?.[2].stroops, "9007199254740993");
});

test("suggestions never step down as urgency rises", () => {
  const fees = suggestFees(market())!.map((item) => BigInt(item.stroops));
  assert.ok(fees[0] <= fees[1] && fees[1] <= fees[2]);
});

test("digits are grouped without rounding", () => {
  assert.equal(groupDigits("0"), "0");
  assert.equal(groupDigits("999"), "999");
  assert.equal(groupDigits("1000"), "1,000");
  assert.equal(groupDigits("9007199254740993"), "9,007,199,254,740,993");
});

test("a bar position is logarithmic and stays between 0 and 1", () => {
  assert.equal(feeShare("100", "100", "1000000"), 0);
  assert.equal(feeShare("1000000", "100", "1000000"), 1);
  assert.ok(Math.abs(feeShare("10000", "100", "1000000") - 0.5) < 1e-9);
  assert.equal(feeShare("50", "100", "1000000"), 0);
  assert.equal(feeShare("99999999", "100", "1000000"), 1);
  assert.equal(feeShare("100", "100", "100"), 0);
  assert.equal(feeShare("0", "0", "1000"), 0);
});

test("a rolling median below the latest base fee keeps both exact amounts", () => {
  const below = readFeeMarket({ ...published, last_ledger_base_fee: "200" });
  assert.deepEqual(feePressure(below), {
    level: "calm",
    detail: "Recent ledgers used 45% of their limit. The median fee charged, 100 stroops, is below the latest base fee of 200.",
  });
  assert.equal(feePressure({ ...below, capacity: null })?.detail,
    "The median fee charged, 100 stroops, is below the latest base fee of 200.");
});

// The fee statistics the provider keeps: the last good reading, its time, and whether a refresh failed since.
const READ = Date.UTC(2026, 11, 7, 14, 30, 47, 250);

test("a reading refreshed on schedule is current and carries no time", () => {
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: READ }), null);
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: READ + 36_000 }), null);
  // Two missed refreshes are still inside the allowance, to the millisecond.
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: READ + FEE_STATS_MAX_AGE_MS }), null);
});

test("a failed refresh dates the kept reading at once, however recent it is", () => {
  assert.deepEqual(feeStatsAsOf({ readAt: READ, failed: true, now: READ + 1_000 }), {
    time: "14:30:47 UTC",
    detail: "The latest refresh of the fee statistics failed. Last read 2026-12-07 14:30:47 UTC.",
  });
});

test("a reading that nothing refreshed is dated once it is older than the allowance", () => {
  // A hidden or offline tab makes no request, so no failure is ever recorded for it.
  assert.deepEqual(feeStatsAsOf({ readAt: READ, failed: false, now: READ + FEE_STATS_MAX_AGE_MS + 1 }), {
    time: "14:30:47 UTC",
    detail: "The fee statistics have not been refreshed. Last read 2026-12-07 14:30:47 UTC.",
  });
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: READ + 3_600_000 })?.time, "14:30:47 UTC");
});

test("a reading from an earlier UTC day carries its date", () => {
  const lateEvening = Date.UTC(2026, 11, 6, 23, 41, 7);
  assert.equal(feeStatsAsOf({ readAt: lateEvening, failed: true, now: lateEvening + 60_000 })?.time, "23:41:07 UTC");
  assert.deepEqual(feeStatsAsOf({ readAt: lateEvening, failed: false, now: Date.UTC(2026, 11, 7, 8, 0, 0) }), {
    time: "6 Dec 23:41 UTC",
    detail: "The fee statistics have not been refreshed. Last read 2026-12-06 23:41:07 UTC.",
  });
});

test("nothing read has no time to carry: it is unavailable, failed or not", () => {
  assert.equal(feeStatsAsOf({ readAt: 0, failed: false, now: READ }), null);
  assert.equal(feeStatsAsOf({ readAt: 0, failed: true, now: READ }), null);
  for (const readAt of [-1, Number.NaN, Number.POSITIVE_INFINITY, 9e15]) assert.equal(feeStatsAsOf({ readAt, failed: true, now: READ }), null);
});

test("a clock behind the read does not age a reading, and a failure still dates it", () => {
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: READ - 5_000 }), null);
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: 0 }), null);
  assert.equal(feeStatsAsOf({ readAt: READ, failed: false, now: Number.NaN }), null);
  assert.equal(feeStatsAsOf({ readAt: READ, failed: true, now: 0 })?.time, "14:30:47 UTC");
});

test("a failed refresh keeps the last reading and its time until the next good read replaces both", () => {
  const first = { ...feeStatsRead(published, READ), ledgers: 3 };
  assert.deepEqual(first, { fees: published, feesAt: READ, feesFailed: false, ledgers: 3 });
  const failed = feeStatsFailed(first);
  // The reading, its time and everything else held are kept; only the failure is recorded.
  assert.deepEqual(failed, { fees: published, feesAt: READ, feesFailed: true, ledgers: 3 });
  assert.equal(failed.fees, published);
  // A second failure changes nothing, so nothing is drawn again for it.
  assert.equal(feeStatsFailed(failed), failed);
  assert.equal(feeStatsAsOf({ readAt: failed.feesAt, failed: failed.feesFailed, now: READ + 30_000 })?.time, "14:30:47 UTC");
  const next = { ...failed, ...feeStatsRead({ ...published, last_ledger: "65704123" }, READ + 60_000) };
  assert.deepEqual([next.fees.last_ledger, next.feesAt, next.feesFailed, next.ledgers], ["65704123", READ + 60_000, false, 3]);
  assert.equal(feeStatsAsOf({ readAt: next.feesAt, failed: next.feesFailed, now: READ + 61_000 }), null);
});

test("a first read that fails leaves no reading: unavailable, with nothing to date", () => {
  const failed = feeStatsFailed({ fees: null, feesAt: 0, feesFailed: false });
  assert.deepEqual(failed, { fees: null, feesAt: 0, feesFailed: true });
  assert.equal(feeStatsAsOf({ readAt: failed.feesAt, failed: failed.feesFailed, now: READ }), null);
  assert.equal(readFeeMarket(failed.fees).charged, null);
});
