import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  overviewLedgerWindow,
  overviewPayments,
  overviewDailyMetric,
} from "../src/lib/overview-model";
import type { Ledger, Statistic } from "../src/lib/stellar-model";

const ledger = (
  sequence: number,
  second: number,
  success: number,
  failed = 0,
): Ledger => ({
  id: String(sequence),
  paging_token: String(sequence),
  sequence,
  hash: "a".repeat(64),
  closed_at: new Date(Date.UTC(2026, 10, 6, 0, 0, second)).toISOString(),
  successful_transaction_count: success,
  failed_transaction_count: failed,
  operation_count: success * 2,
  base_fee_in_stroops: 100,
  base_reserve_in_stroops: 5000000,
  protocol_version: 23,
});

test("overview measures throughput between closes, keeps counts separate and compares equal ledger groups", () => {
  const model = overviewLedgerWindow([
    ledger(5, 20, 40, 10),
    ledger(1, 0, 100),
    ledger(4, 15, 30),
    ledger(2, 5, 10),
    ledger(3, 10, 20),
  ]);
  assert.equal(model.total, 210);
  assert.equal(model.operations, 400);
  assert.equal(model.tps, 5.5);
  assert.equal(model.closeTime, 5);
  assert.equal(model.successRate, (200 / 210) * 100);
  assert.equal(model.change?.before, 110);
  assert.equal(model.change?.after, 80);
  assert.equal(model.change?.ledgers, 2);
  assert.equal(model.points[0].tps, null);
  assert.equal(model.points[4].tps, 10);
});

test("missing closes and no transactions do not become zero throughput or zero success", () => {
  assert.equal(overviewLedgerWindow([]).tps, null);
  assert.equal(overviewLedgerWindow([ledger(1, 0, 0)]).successRate, null);
  const model = overviewLedgerWindow([ledger(1, 0, 10), ledger(3, 10, 20)]);
  assert.equal(model.tps, null);
  assert.equal(model.closeTime, null);
  assert.equal(model.points[1].tps, null);
  assert.equal(
    overviewLedgerWindow([ledger(1, 0, 10), ledger(2, 0, 20)]).tps,
    null,
  );
});

test("payment chart uses a fixed UTC range with explicit missing and unfinished days", () => {
  const rows: Statistic[] = [
    {
      timestamp: "2026-11-04T00:00:00Z",
      complete: true,
      direct: "10",
      path: "2",
    },
    {
      timestamp: "2026-11-06T00:00:00Z",
      complete: false,
      direct: "0",
      path: "1",
    },
  ];
  const model = overviewPayments(rows, "2026-11-06", 3);
  assert.deepEqual(
    model.points.map((p) => [p.key, p.total, p.state]),
    [
      ["2026-11-04", 12, "complete"],
      ["2026-11-05", null, "missing"],
      ["2026-11-06", 1, "partial"],
    ],
  );
  assert.equal(model.total, null);
  assert.equal(model.coveredDays, 2);
  assert.equal(model.hasPartial, true);
  assert.equal(
    overviewPayments(rows, "2026-11-04", 1).points[0].state,
    "partial",
  );
});

test("daily snapshot compares adjacent completed UTC days and never substitutes missing values", () => {
  const rows: Statistic[] = [
    { timestamp: "2026-11-06T00:00:00Z", complete: false, active: "999" },
    { timestamp: "2026-11-05T00:00:00Z", complete: true, active: "30" },
    { timestamp: "2026-11-04T00:00:00Z", complete: true, active: "20" },
  ];
  const model = overviewDailyMetric(rows, "active", "2026-11-06");
  assert.equal(model?.key, "2026-11-05");
  assert.equal(model?.value, 30);
  assert.equal(model?.change, 50);
  assert.equal(
    overviewDailyMetric([rows[1]], "active", "2026-11-06")?.change,
    null,
  );
  assert.equal(
    overviewDailyMetric([{ ...rows[1], active: null }], "active", "2026-11-06"),
    null,
  );
  assert.equal(
    overviewDailyMetric(
      [{ ...rows[1], active: "9007199254740993" }],
      "active",
      "2026-11-06",
    ),
    null,
  );
  assert.equal(
    overviewDailyMetric([{ ...rows[1], active: "0" }], "active", "2026-11-06")
      ?.value,
    0,
  );
});
