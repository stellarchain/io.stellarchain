import { test } from "node:test";
import assert from "node:assert/strict";
import * as history from "../src/lib/account-history-window";
import { dayOffset } from "../src/lib/utc-day";
import { recordedUtcDay, recordedUtcHour } from "../src/lib/recorded-chain-time";

const id = "GDL4GWKCDZDD5I624VDZOQNEIRBJG4PXUAKAJCJDGQQBBBWA7RI4DWP5";
test("custom history keys isolate each selected interval and reject invalid ranges before reading", async () => {
  const now = Date.parse("2026-11-06T12:00:00Z");
  assert.notEqual(history.fullHistoryKey(id, now, "activity", { from: "2026-01-01", to: "2026-02-01" }),
    history.fullHistoryKey(id, now, "activity", { from: "2026-02-01", to: "2026-03-01" }));
  let reads = 0;
  await assert.rejects(history.loadFullValueHistory(id, now, async () => { reads++; }, {
    from: "2026-11-06", to: "2026-11-06",
  }), /end date/);
  assert.equal(reads, 0);
});
test("current All boundary follows the account feed's coverage flag (archive limitation documented)", async () => {
  assert.equal(typeof history.accountHistoryStart, "function");
  const raw = {
    coverage: { complete: true },
    _embedded: { records: [{ created_at: "2024-02-29T12:00:00Z" }] },
  };
  assert.equal(history.accountHistoryStart(raw, "2026-11-07"), "2024-02-29");
  assert.equal(
    history.accountHistoryStart(
      { ...raw, coverage: { complete: false } },
      "2026-11-07",
    ),
    "2015-09-30",
  );
  assert.throws(() =>
    history.accountHistoryStart(
      {
        ...raw,
        _embedded: { records: [{ created_at: "2027-01-01T00:00:00Z" }] },
      },
      "2026-11-07",
    ),
  );
});
test("account All history uses the earliest operation's UTC day", () => {
  const feed = (created_at: string) => ({
    coverage: { complete: true },
    _embedded: { records: [{ created_at }] },
  });
  assert.equal(history.accountHistoryStart(feed("2026-11-16T00:30:00+02:00"), "2026-11-16"), "2026-11-15");
  assert.equal(history.accountHistoryStart(feed("2026-11-14T23:30:00-02:00"), "2026-11-16"), "2026-11-15");
  assert.throws(() => history.accountHistoryStart(feed("2026-11-15T23:30:00-02:00"), "2026-11-16"), /earliest activity/);
  assert.throws(() => history.accountHistoryStart(feed("2026-02-29T01:00:00+02:00"), "2026-11-16"), /earliest activity/);
});

test("recorded UTC day projection preserves offsets and leaves unverified dates unavailable", () => {
  assert.equal(recordedUtcDay("2026-11-02T00:30:00+02:00"), "2026-11-01");
  assert.equal(recordedUtcDay("2026-11-01T23:30:00-02:00"), "2026-11-02");
  assert.equal(recordedUtcHour("2026-11-02T00:30:00.0000001+02:00"), "2026-11-01T22");
  assert.equal(recordedUtcHour("2026-11-01T23:30:00-02:00"), "2026-11-02T01");
  for (const value of [null, "2026-11-02", "2026-02-29T00:00:00Z", "9999-12-31T23:30:00-02:00"]) {
    assert.equal(recordedUtcDay(value), null);
  }
});
for (const [label, gap] of [
  ["truncation", { truncated: true }],
  ["missing ledgers", { missing_ranges: [{ from_ledger: 500, to_ledger: 600 }] }],
] as const) {
  test(`account All history does not narrow its origin when the source reports ${label}`, () => {
    assert.equal(history.accountHistoryStart({
      coverage: { complete: true, ...gap },
      _embedded: { records: [{ created_at: "2024-02-29T12:00:00Z" }] },
    }, "2026-11-07"), "2015-09-30");
  });
}

test("full value history joins bounded concurrent reads without gaps, duplicates or decimal loss", async () => {
  assert.equal(typeof history.loadFullValueHistory, "function");
  let active = 0,
    peak = 0;
  const paths: string[] = [];
  const result = await history.loadFullValueHistory(
    id,
    Date.parse("2026-11-06T12:00:00Z"),
    async (path: string) => {
      paths.push(path);
      if (path.includes("/operations?"))
        return {
          coverage: { complete: true },
          _embedded: { records: [{ created_at: "2024-01-01T00:00:00Z" }] },
        };
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 2));
      active--;
      const u = new URL(path, "https://test.invalid"),
        from = u.searchParams.get("from")!,
        to = u.searchParams.get("to")!;
      const n = (Date.parse(to) - Date.parse(from)) / 86400000;
      assert.ok(n <= 365);
      return {
        account_id: id,
        network: "stellar-mainnet",
        definition_version: "classic-account-value-v1",
        range: { from, to, timezone: "UTC", granularity: "day" },
        quote_asset:
          "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
        method: {
          holdings: "classic-account-balances",
          prices: "daily-dex-vwap",
          max_price_carry_days: 7,
        },
        snapshot: {
          ledger: 65342000,
          closed_at: "2026-11-06T12:00:00Z",
          computed_at: "2026-11-06T12:00:01Z",
        },
        coverage: { status: "complete", gaps: [] },
        buckets: Array.from({ length: n }, (_, i) => ({
          date: dayOffset(from, i),
          state: dayOffset(from, i) === "2026-11-06" ? "open" : "complete",
          value: "1.000000000000000001",
          priced_value: "1.000000000000000001",
          balance_coverage: "complete",
          held_asset_count: 1,
          priced_asset_count: 1,
          carried_price_count: 0,
          oldest_price_date: dayOffset(from, i),
        })),
      };
    },
    { from: "2024-01-01", to: "2026-11-07" },
  );
  assert.equal(result.range.from, "2024-01-01");
  assert.equal(result.range.to, "2026-11-07");
  assert.equal(result.points.length, 1041);
  assert.equal(new Set(result.points.map((p) => p.date)).size, 1041);
  assert.equal(result.points[0].value, "1.000000000000000001");
  assert.equal(result.points.at(-1)?.state, "open");
  assert.equal(peak, 2);
  assert.equal(paths.length, 3);
  assert.ok(paths.every(path => path.includes("/value-history?")), "explicit ranges must not depend on the earliest-operation feed");
});
test("combining activity uses exact successful attempts, not an average of success percentages", async () => {
  assert.equal(typeof history.loadFullActivityHistory, "function");
  let page = 0;
  const result = await history.loadFullActivityHistory(
    id,
    Date.parse("2026-11-06T12:00:00Z"),
    async (path: string) => {
      if (path.includes("/operations?"))
        return {
          coverage: { complete: true },
          _embedded: { records: [{ created_at: "2025-01-01T00:00:00Z" }] },
        };
      const u = new URL(path, "https://test.invalid"),
        from = u.searchParams.get("from")!,
        to = u.searchParams.get("to")!,
        n = (Date.parse(to) - Date.parse(from)) / 86400000,
        first = page++ === 0,
        count = first ? 1 : 3,
        success = first ? 1 : 0;
      return {
        account_id: id,
        network: "stellar-mainnet",
        definition_version: "account-operations-v1",
        range: {
          from,
          to,
          timezone: "UTC",
          granularity: "day",
          include_failed: true,
        },
        snapshot: {
          ledger: 65342000,
          closed_at: "2026-11-06T12:00:00Z",
          computed_at: "2026-11-06T12:00:01Z",
        },
        coverage: { status: "complete", gaps: [] },
        summary: {
          operation_count: count,
          successful_operation_count: success,
          failed_operation_count: count - success,
          transaction_count: count,
          active_day_count: 1,
        },
        buckets: Array.from({ length: n }, (_, i) => ({
          date: dayOffset(from, i),
          state: dayOffset(from, i) === "2026-11-06" ? "open" : "complete",
          operation_count: i === 0 ? count : 0,
          successful_operation_count: i === 0 ? success : 0,
          failed_operation_count: i === 0 ? count - success : 0,
          transaction_count: i === 0 ? count : 0,
        })),
      };
    },
    { from: "2025-01-01", to: "2026-11-07" },
  );
  assert.equal(result.model.operations, 4);
  assert.equal(result.model.activeDays, 2);
  assert.equal(result.model.successRate, 25);
  assert.equal(result.model.days.length, 675);
});
