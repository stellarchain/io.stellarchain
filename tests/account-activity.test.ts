import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountActivity,
  mergeAccountOperations,
  activityPeriodStart,
  activityPeriodNeedsMore,
} from "../src/lib/account-activity";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";
const op = (id: string, at: string, hash = id): EvidenceOperation => ({
  id,
  paging_token: id,
  type: "payment",
  source_account: "source",
  transaction_hash: hash,
  transaction_successful: true,
  created_at: at,
});
test("automatic account history covers the entire selected UTC period before stopping", () => {
  const observed = Date.parse("2026-11-03T21:00:00Z");
  const start = Date.parse("2026-10-05T00:00:00Z");
  assert.equal(activityPeriodStart(observed, 30), start);
  assert.equal(activityPeriodNeedsMore(start + 1, observed, 30, true), true);
  assert.equal(activityPeriodNeedsMore(start, observed, 30, true), true);
  assert.equal(activityPeriodNeedsMore(start - 1, observed, 30, true), false);
  assert.equal(activityPeriodNeedsMore(null, observed, 30, true), true);
  assert.equal(activityPeriodNeedsMore(null, observed, 30, false), false);
  assert.equal(activityPeriodNeedsMore(start - 1, observed, 90, true), true);
  assert.equal(activityPeriodStart(observed, 365), Date.parse("2025-11-04T00:00:00Z"));
});
test("annual activity retains every loaded operation beyond the former window cap", () => {
  const rows = Array.from({ length: 1001 }, (_, i) => op(String(i + 1), "2026-11-03T08:00:00Z"));
  const model = accountActivity(rows, { observedAt: Date.parse("2026-11-03T10:00:00Z"), days: 365, hasMore: true, sourceComplete: false });
  assert.equal(model.operations, 1001);
  assert.equal(model.days.at(-1)?.count, 1001);
});
test("account calendar deduplicates operations and distinguishes unknown days from known zeroes", () => {
  const a = op("1", "2026-11-02T22:10:00Z", "same"),
    b = op("2", "2026-11-03T08:30:00Z", "same");
  const result = accountActivity([a, a, b, op("3", "2026-11-04T00:00:00Z")], {
    observedAt: Date.parse("2026-11-03T10:00:00Z"),
    days: 30,
    hasMore: true,
    sourceComplete: true,
  });
  assert.equal(result.operations, 2);
  assert.equal(result.transactions, 1);
  assert.equal(result.activeDays, 2);
  assert.deepEqual(
    result.days.find((d) => d.key === "2026-11-01")?.count,
    null,
  );
  assert.equal(
    result.days.find((d) => d.key === "2026-11-02")?.state,
    "partial",
  );
  assert.equal(result.hours.find((d) => d.key === "2026-11-02T23")?.count, 0);
  assert.equal(result.days.at(-1)?.state, "partial");
});
test("exhausted complete history establishes zeroes; an incomplete source does not", () => {
  const options = {
    observedAt: Date.parse("2026-11-03T10:00:00Z"),
    days: 30,
    hasMore: false,
  };
  assert.equal(
    accountActivity([], { ...options, sourceComplete: true }).days[0]?.count,
    0,
  );
  assert.equal(
    accountActivity([], { ...options, sourceComplete: false }).days[0]?.count,
    null,
  );
  assert.equal(
    accountActivity([], { ...options, sourceComplete: false }).successRate,
    null,
  );
});
test("account pagination merges exact operation IDs in descending order without duplicate rows", () => {
  const a = op("9007199254740993", "2026-11-03T10:00:00Z"),
    b = op("9007199254740994", "2026-11-03T10:01:00Z");
  assert.deepEqual(
    mergeAccountOperations([[a], [a, b]]).map((r) => r.id),
    [b.id, a.id],
  );
  assert.equal(mergeAccountOperations([[a, b]], 1).length, 1);
});
