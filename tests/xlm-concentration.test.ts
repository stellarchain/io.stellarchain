import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeXlmConcentration, xlmConcentrationPath } from "../src/lib/xlm-concentration";

const tier = (top_n: number, pct: number) => ({
  top_n,
  holders: top_n,
  balance_stroops: String(top_n * 1_000_000_000),
  balance_xlm: `${top_n * 100}.0000000`,
  share_bps: Math.round(pct * 100),
  share_pct: pct,
});

const monthRow = (month: string, label: string, status: "measured" | "provisional", complete: boolean) => ({
  month,
  label,
  status,
  complete,
  reason: complete ? null : "Month end still open",
  snapshot_ledger: 65822719,
  snapshot_closed_at: "2026-12-04T12:00:00Z",
  circulating_stroops: "300000000000000000",
  circulating_xlm: "30000000000.0000000",
  burn_account_stroops: "0",
  fee_pool_stroops: "1000000",
  funded_accounts: 8500000,
  contract_balances: 12000,
  source: "orion-account-state",
  top_10: tier(10, 41.25),
  top_100: tier(100, 62.5),
  top_1000: tier(1000, 81.75),
});

test("xlmConcentrationPath clamps requested months between 1 and 36", () => {
  assert.equal(xlmConcentrationPath(12), "/statistics/accounts/xlm-concentration?months=12");
  assert.equal(xlmConcentrationPath(0), "/statistics/accounts/xlm-concentration?months=1");
  assert.equal(xlmConcentrationPath(99), "/statistics/accounts/xlm-concentration?months=36");
});

test("decodeXlmConcentration handles measured, provisional, empty, and invalid payloads", () => {
  const valid = decodeXlmConcentration({
    _embedded: {
      records: [
        monthRow("2026-11", "Nov 2026", "measured", true),
        monthRow("2026-12", "Dec 2026", "provisional", false),
      ],
    },
    coverage: {
      complete: false,
      measured_months: 11,
      provisional_months: 1,
      minimum_ledger: 60000000,
      valid_through: 65822719,
      missing_months: [],
      missing_ranges: [],
      observed_at: "2026-12-04T12:00:00Z",
      reason: "Includes open month",
      source: "orion-account-state",
    },
  });
  assert.equal(valid.records.length, 2);
  assert.equal(valid.records[0].status, "measured");
  assert.equal(valid.records[1].status, "provisional");
  assert.equal(valid.coverage.complete, false);

  const empty = decodeXlmConcentration({
    _embedded: { records: [] },
    coverage: {
      complete: true,
      measured_months: 0,
      provisional_months: 0,
      minimum_ledger: 0,
      valid_through: 0,
      observed_at: "2026-12-04T12:00:00Z",
      source: "orion-account-state",
    },
  });
  assert.equal(empty.records.length, 0);

  assert.throws(() => decodeXlmConcentration({ _embedded: { records: [{ month: "bad" }] } }), /invalid XLM concentration/i);
});
