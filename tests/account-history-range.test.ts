import { test } from "node:test";
import assert from "node:assert/strict";
import { accountCustomRange } from "../src/lib/account-history-range";

const now = Date.parse("2026-11-06T12:00:00Z");
test("account custom dates include the entire end date, including a single day and leap day", () => {
  assert.deepEqual(accountCustomRange("2024-02-29", "2024-02-29", now), {
    from: "2024-02-29", to: "2024-03-01",
  });
  assert.deepEqual(accountCustomRange("2015-09-30", "2026-11-06", now), {
    from: "2015-09-30", to: "2026-11-07",
  });
});
test("custom dates reject invalid, reversed, future and pre-network ranges", () => {
  for (const [from, to] of [["2023-02-29", "2024-01-01"], ["", "2026-01-01"],
    ["2026-11-06", "2026-11-05"], ["2015-09-29", "2026-11-06"],
    ["2026-11-01", "2026-11-07"]]) {
    assert.throws(() => accountCustomRange(from, to, now));
  }
});
