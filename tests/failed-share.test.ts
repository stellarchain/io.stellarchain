import { test } from "node:test";
import assert from "node:assert/strict";
import { failedShareScale } from "../src/lib/failed-share";

test("the peak is the highest share a day measured, and the axis ends there", () => {
  // The live Mainnet period of 2026-12-07 peaked at 52.5%.
  assert.deepEqual(failedShareScale([0.12, 0.525, 0.3]), { top: 0.525, peak: 0.525, peakIndex: 1 });
  assert.deepEqual(failedShareScale([1, 0.4]), { top: 1, peak: 1, peakIndex: 0 });
});

test("a quiet period keeps the 10% axis but prints its own peak", () => {
  const quiet = failedShareScale([0.012, 0.034, 0.02]);
  assert.equal(quiet.top, 0.1);
  assert.equal(quiet.peak, 0.034);
  assert.equal(quiet.peakIndex, 1);
  // A period in which nothing failed peaked at zero, not at the axis floor.
  assert.deepEqual(failedShareScale([0, 0, 0]), { top: 0.1, peak: 0, peakIndex: 0 });
  // Exactly at the floor, the floor and the peak agree.
  assert.deepEqual(failedShareScale([0.1]), { top: 0.1, peak: 0.1, peakIndex: 0 });
});

test("days without a complete observation are gaps and never the peak", () => {
  assert.deepEqual(failedShareScale([null, 0.04, null, 0.07, null]), { top: 0.1, peak: 0.07, peakIndex: 3 });
  // The earliest day wins a tie, so the lit column does not depend on iteration order.
  assert.equal(failedShareScale([null, 0.3, 0.3]).peakIndex, 1);
  for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, -0.2]) assert.deepEqual(failedShareScale([invalid, 0.02]), { top: 0.1, peak: 0.02, peakIndex: 1 });
});

test("a period with no measured day has a scale but no peak", () => {
  assert.deepEqual(failedShareScale([]), { top: 0.1, peak: null, peakIndex: null });
  assert.deepEqual(failedShareScale([null, null]), { top: 0.1, peak: null, peakIndex: null });
});
