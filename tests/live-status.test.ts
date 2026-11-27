import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceFeedClock, INITIAL_FEED_CLOCK, MAX_FEED_LAG, steadyStatus } from "../src/lib/live-status";

test("a status is shown as it is until the stream has been live", () => {
  assert.deepEqual(steadyStatus("connecting", false), { shown: "connecting", live: false });
  assert.deepEqual(steadyStatus("live", false), { shown: "live", live: true });
});

test("after being live, a hand-over between connections still reads as live", () => {
  assert.deepEqual(steadyStatus("connecting", true), { shown: "live", live: true });
  assert.deepEqual(steadyStatus("live", true), { shown: "live", live: true });
});

test("late data, failure and a pause are shown at once and end the live state", () => {
  for (const status of ["reconnecting", "offline", "paused"] as const) {
    assert.deepEqual(steadyStatus(status, true), { shown: status, live: false });
    assert.deepEqual(steadyStatus(status, false), { shown: status, live: false });
  }
  // Having dropped out, the next "connecting" is a real reconnect, not a hand-over.
  const dropped = steadyStatus("reconnecting", true);
  assert.equal(steadyStatus("connecting", dropped.live).shown, "connecting");
});

test("the first ledger sets the sequence but measures no delay", () => {
  const clock = advanceFeedClock(INITIAL_FEED_CLOCK, 10_000, { sequence: 5, closedAt: 6_000 });
  assert.deepEqual(clock, { now: 10_000, sequence: 5, lag: 0, synced: false });
});

test("a ledger arriving while watching measures the feed's delay", () => {
  const first = advanceFeedClock(INITIAL_FEED_CLOCK, 10_000, { sequence: 5, closedAt: 6_000 });
  const same = advanceFeedClock(first, 12_000, { sequence: 5, closedAt: 6_000 });
  assert.deepEqual(same, { now: 12_000, sequence: 5, lag: 0, synced: false });
  const next = advanceFeedClock(same, 14_500, { sequence: 6, closedAt: 11_000 });
  assert.deepEqual(next, { now: 14_500, sequence: 6, lag: 3_500, synced: true });
  // Later ticks on the same ledger keep the measurement.
  assert.deepEqual(advanceFeedClock(next, 15_000, { sequence: 6, closedAt: 11_000 }), { now: 15_000, sequence: 6, lag: 3_500, synced: true });
});

test("the delay is never negative and is capped when the feed stalls", () => {
  const first = advanceFeedClock(INITIAL_FEED_CLOCK, 1_000, { sequence: 1, closedAt: 500 });
  assert.equal(advanceFeedClock(first, 2_000, { sequence: 2, closedAt: 9_000 }).lag, 0);
  assert.equal(advanceFeedClock(first, 600_000, { sequence: 2, closedAt: 1_000 }).lag, MAX_FEED_LAG);
});

test("without ledgers only the time advances", () => {
  assert.deepEqual(advanceFeedClock(INITIAL_FEED_CLOCK, 42, null), { ...INITIAL_FEED_CLOCK, now: 42 });
});
