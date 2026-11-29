import { test } from "node:test";
import assert from "node:assert/strict";
import * as summary from "../src/lib/contract-directory-summary";

test("directory KPIs use catalog metadata rather than the loaded page", () => {
  assert.equal(typeof summary.contractDirectorySummary, "function");
  const model = summary.contractDirectorySummary({
    _embedded: {
      total_indexed: "9007199254740993",
      invocations_24h: 1000,
      unique_callers_24h: 250,
      failed_invocations_24h: 25,
    },
    activity_coverage: { complete: true, window: "rolling_24h" },
  });
  assert.equal(model.total, BigInt("9007199254740993"));
  assert.equal(model.calls, BigInt(1000));
  assert.equal(model.callers, BigInt(250));
  assert.equal(model.success, 97.5);
  assert.equal(model.partial, false);
});

test("unknown counts stay unavailable while a reported zero stays zero", () => {
  assert.equal(typeof summary.contractDirectorySummary, "function");
  const missing = summary.contractDirectorySummary(undefined);
  assert.equal(missing.total, null);
  assert.equal(missing.calls, null);
  assert.equal(missing.callers, null);
  assert.equal(missing.success, null);
  const zero = summary.contractDirectorySummary({
    _embedded: {
      total_indexed: 0,
      invocations_24h: "0",
      unique_callers_24h: 0,
      failed_invocations_24h: 0,
    },
    activity_coverage: { complete: true, window: "rolling_24h" },
  });
  assert.equal(zero.total, BigInt(0));
  assert.equal(zero.calls, BigInt(0));
  assert.equal(zero.callers, BigInt(0));
  assert.equal(zero.success, null);
});

test("explicit gaps keep rolling contract network counts and withhold the success rate", () => {
  for (const gap of [{ truncated: true }, { missing_ranges: [{ from_ledger: 65361570, to_ledger: 65361575 }] }]) {
    const activity_coverage = { complete: true, window: "rolling_24h", ...gap };
    assert.deepEqual(summary.contractDirectorySummary({
      _embedded: { total_indexed: 10, invocations_24h: "100", failed_invocations_24h: "10", unique_callers_24h: "30" },
      activity_coverage,
    }), { total: BigInt(10), calls: BigInt(100), callers: BigInt(30), success: null, partial: true });
  }
});

test("malformed, inconsistent and incomplete outcomes cannot claim execution success", () => {
  assert.equal(typeof summary.contractDirectorySummary, "function");
  const invalid = summary.contractDirectorySummary({
    _embedded: {
      total_indexed: Number.MAX_SAFE_INTEGER + 1,
      invocations_24h: 10,
      unique_callers_24h: 11,
      failed_invocations_24h: 20,
    },
    activity_coverage: { complete: true, window: "rolling_24h" },
  });
  assert.equal(invalid.total, null);
  assert.equal(invalid.callers, null);
  assert.equal(invalid.success, null);
  const partial = summary.contractDirectorySummary({
    _embedded: {
      total_indexed: -1,
      invocations_24h: "10",
      failed_invocations_24h: 0,
    },
    activity_coverage: { complete: false, window: "rolling_24h" },
  });
  assert.equal(partial.total, null);
  assert.equal(partial.calls, BigInt(10));
  assert.equal(partial.success, null);
  assert.equal(partial.partial, true);
  const wrongWindow = summary.contractDirectorySummary({
    _embedded: {
      total_indexed: 100,
      invocations_24h: 10,
      failed_invocations_24h: 0,
    },
    activity_coverage: { complete: true, window: "all" },
  });
  assert.equal(wrongWindow.total, BigInt(100));
  assert.equal(wrongWindow.calls, null);
  assert.equal(wrongWindow.success, null);
});
