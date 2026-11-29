import { test } from "node:test";
import assert from "node:assert/strict";
import * as contracts from "../src/lib/contract-directory";
import { contractDirectorySummary } from "../src/lib/contract-directory-summary";

test("contract search, executable filters and supported sorting precede server pagination", () => {
  assert.equal(typeof contracts.contractDirectoryPath, "function");
  const url = new URL(
    contracts.contractDirectoryPath({
      search: " CCW67 ",
      kind: "stellar_asset",
      sort: "invocations_24h",
      order: "desc",
    }),
    "https://example.invalid",
  );
  assert.equal(url.searchParams.get("search"), "CCW67");
  assert.equal(url.searchParams.get("executable_type"), "stellar_asset");
  assert.equal(url.searchParams.get("sort"), "invocations_24h");
  assert.throws(() =>
    contracts.contractDirectoryPath({
      search: "",
      kind: "all",
      sort: "unique_callers_24h" as never,
      order: "desc",
    }),
  );
});

test("network history distinguishes complete days, missing data and exact fees, and never sums daily uniques", () => {
  assert.equal(typeof contracts.contractNetworkModel, "function");
  const range = {
    from: "2026-11-04",
    to: "2026-11-05",
    previousFrom: "2026-11-02",
    previousTo: "2026-11-03",
    days: 2,
  };
  const day = (
    date: string,
    calls: string,
    failed: string,
    active: string,
    fee: string,
  ) => ({
    timestamp: date + "T00:00:00Z",
    complete: true,
    invocations: calls,
    failed_calls: failed,
    active,
    resource_fees: fee,
    instructions: "9000",
  });
  const model = contracts.contractNetworkModel(
    [
      day("2026-11-04", "100", "10", "20", "9007199254740993"),
      day("2026-11-05", "300", "0", "40", "7"),
      day("2026-11-02", "100", "0", "10", "10"),
      day("2026-11-03", "100", "0", "20", "10"),
      { ...day("2026-11-06", "99999", "0", "99999", "99999"), complete: false },
    ],
    range,
  );
  assert.equal(model.summary.invocations.exact, "400");
  assert.equal(model.summary.active.value, 30);
  assert.equal(model.summary.success.value, 97.5);
  assert.equal(model.summary.fees.exact, "900719925.4741000");
  assert.equal(model.summary.invocations.change, 100);
  assert.equal(model.days.length, 2);
  const missing = contracts.contractNetworkModel(
    [day("2026-11-04", "100", "10", "20", "7")],
    range,
  );
  assert.equal(missing.days[1].invocations, null);
  assert.equal(missing.summary.invocations.value, null);
  assert.equal(missing.covered, 1);
});

test("catalog and history preserve exact digit strings while rows use safe numbers", () => {
  const digits = "9".repeat(40);
  const raw = "000" + digits;
  const summary = contractDirectorySummary({
    _embedded: { total_indexed: raw, invocations_24h: raw, failed_invocations_24h: "0" },
    activity_coverage: { complete: true, window: "rolling_24h" },
  });
  assert.equal(summary.total, BigInt(digits));
  assert.equal(summary.calls, BigInt(digits));
  assert.equal(summary.success, 100);
  const day = "2026-11-04";
  const history = contracts.contractNetworkModel(
    [{ timestamp: day, complete: true, invocations: raw, failed_calls: "0" }],
    { from: day, to: day, previousFrom: null, previousTo: null, days: 1 },
  );
  assert.equal(history.summary.invocations.exact, digits);
  assert.equal(history.summary.success.value, 100);

  const max = Number.MAX_SAFE_INTEGER;
  assert.equal(contracts.contractRowMetrics({ invocations_24h: max }).calls, max);
  assert.equal(contracts.contractRowMetrics({ invocations_24h: max + 1 }).calls, null);
});

test("missing invocation coverage is not zero activity or perfect execution", () => {
  assert.equal(typeof contracts.contractRowMetrics, "function");
  assert.equal(
    contracts.contractRowMetrics({
      contract_id: "contract",
      executable_type: "wasm",
    }).success,
    null,
  );
  assert.equal(
    contracts.contractRowMetrics({
      invocations_24h: 0,
      failed_invocations_24h: 0,
      activity_coverage: { complete: true },
    }).success,
    null,
  );
  assert.equal(
    contracts.contractRowMetrics({
      invocations_24h: 10,
      failed_invocations_24h: 20,
      activity_coverage: { complete: true },
    }).success,
    null,
  );
  const valid = contracts.contractRowMetrics({
    invocations_24h: 10,
    failed_invocations_24h: 2,
    activity_coverage: { complete: true },
  });
  assert.equal(valid.success, 80);
  assert.equal(valid.calls, 10);
});

test("explicit gaps keep rolling contract row counts and withhold the success rate", () => {
  for (const gap of [{ truncated: true }, { missing_ranges: [{ from_ledger: 65361570, to_ledger: 65361575 }] }]) {
    const activity_coverage = { complete: true, ...gap };
    assert.deepEqual(contracts.contractRowMetrics({
      invocations_24h: 100, failed_invocations_24h: 10, unique_callers_24h: 30, activity_coverage,
    }), { calls: 100, failed: 10, callers: 30, success: null, partial: true });
  }
});

test("All history starts at Soroban mainnet, and the initial unready clock makes no history request", () => {
  assert.equal(typeof contracts.contractHistoryRange, "function");
  assert.equal(contracts.contractHistoryRange(0, "30"), null);
  const range = contracts.contractHistoryRange(
    Date.parse("2026-11-07T12:00:00Z"),
    "all",
  )!;
  assert.equal(range.from, "2024-02-20");
  assert.equal(range.to, "2026-11-06");
  assert.equal(range.previousFrom, null);
});

test("duplicate or inconsistent daily outcomes remain gaps rather than plausible metrics", () => {
  assert.equal(typeof contracts.contractNetworkModel, "function");
  const range = {
    from: "2026-11-04",
    to: "2026-11-05",
    previousFrom: null,
    previousTo: null,
    days: 2,
  };
  const row = {
    timestamp: "2026-11-04T00:00:00Z",
    complete: true,
    invocations: "10",
    failed_calls: "20",
    active: "5",
    resource_fees: "10",
  };
  const model = contracts.contractNetworkModel(
    [
      row,
      { ...row, timestamp: "2026-11-05T00:00:00Z" },
      { ...row, timestamp: "2026-11-05T00:00:00Z" },
    ],
    range,
  );
  assert.equal(model.days[0].success, null);
  assert.equal(model.days[1].invocations, null);
  assert.equal(model.summary.success.value, null);
});

test("a known zero-call day contributes no attempts, without erasing outcomes from active days", () => {
  const range = { from: "2026-11-04", to: "2026-11-05", previousFrom: null, previousTo: null, days: 2 };
  const model=contracts.contractNetworkModel([
    {timestamp:"2026-11-04T00:00:00Z",complete:true,invocations:"100",failed_calls:"10"},
    {timestamp:"2026-11-05T00:00:00Z",complete:true,invocations:"0",failed_calls:"0"},
  ],range);
  assert.equal(model.summary.success.value,90);
});
