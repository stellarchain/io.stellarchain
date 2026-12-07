import { test } from "node:test";
import assert from "node:assert/strict";
import { windowLimiter } from "../src/lib/window-limiter";

test("a key is permitted its limit in a window, refused beyond it, and permitted again in the next window", async () => {
  let at = 0;
  const permit = windowLimiter(3, 1_000, { now: () => at });
  assert.deepEqual([await permit("a"), await permit("a"), await permit("a"), await permit("a")], [true, true, true, false]);
  at = 999;
  assert.equal(await permit("a"), false);
  at = 1_000;
  assert.deepEqual([await permit("a"), await permit("a"), await permit("a"), await permit("a")], [true, true, true, false]);
});

test("keys are counted separately", async () => {
  const permit = windowLimiter(1, 1_000, { now: () => 0 });
  assert.deepEqual([await permit("a"), await permit("b"), await permit("a"), await permit("b")], [true, true, false, false]);
});

test("a limit of zero permits nothing", async () => {
  const permit = windowLimiter(0, 1_000, { now: () => 0 });
  assert.equal(await permit("a"), false);
});

test("the table stays bounded: expired windows go first, then the oldest open one", async () => {
  let at = 0;
  const permit = windowLimiter(1, 1_000, { maxKeys: 2, now: () => at });
  assert.equal(await permit("a"), true);
  at = 500;
  assert.equal(await permit("b"), true);
  // Both windows are open and the table is full: "a", the oldest, gives way to "c".
  assert.equal(await permit("c"), true);
  assert.equal(await permit("b"), false, "an open window that stayed keeps its count");
  at = 1_600;
  // "b" (opened at 500) has expired and is dropped to admit "d"; "c" (also 500) expired too.
  assert.equal(await permit("d"), true);
  assert.equal(await permit("b"), true);
});
