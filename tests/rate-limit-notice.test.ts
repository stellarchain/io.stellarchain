import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createRateLimitNoticeStore, isRateLimitMessage } from "../src/lib/rate-limit-notice";

test("concurrent failures extend one cooldown without reopening a dismissed incident", () => {
  let now = 1000;
  const notice = createRateLimitNoticeStore(() => now);
  notice.report("5");
  assert.deepEqual(notice.getSnapshot(), { retryAt: 6000, open: true });
  notice.dismiss();
  now = 2000;
  notice.report("6");
  assert.deepEqual(notice.getSnapshot(), { retryAt: 8000, open: false });
  notice.show();
  assert.equal(notice.getSnapshot()?.open, true);
});

test("one retry respects Retry-After and calls only mounted failed readers", () => {
  let now = 1000;
  const notice = createRateLimitNoticeStore(() => now);
  const calls: string[] = [];
  notice.registerRetry(() => calls.push("activity"));
  notice.registerRetry(() => calls.push("value"));
  const remove = notice.registerRetry(() => calls.push("unmounted"));
  remove();
  notice.report("2");
  assert.equal(notice.retry(), false);
  assert.deepEqual(calls, []);
  now = 3000;
  assert.equal(notice.retry(), true);
  assert.deepEqual(calls, ["activity", "value"]);
  assert.equal(notice.getSnapshot(), null);
  assert.equal(notice.retry(), false);
  notice.report("3");
  assert.equal(notice.getSnapshot()?.open, true);
});

test("rate limit detection includes SDK and wrapped errors without swallowing ordinary failures", () => {
  assert.equal(isRateLimitMessage("Too many requests. Please try again shortly."), true);
  assert.equal(isRateLimitMessage("Update failed; showing the last checked response. Too many requests. Try again shortly."), true);
  assert.equal(isRateLimitMessage("Data is temporarily unavailable (503). Please try again."), false);
  assert.equal(isRateLimitMessage("This record was not found on Stellar mainnet."), false);
});
