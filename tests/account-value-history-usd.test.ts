import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountValueHistoryPath,
  accountValueSummary,
  parseAccountValueHistory,
} from "../src/lib/account-value-history";

const acct = "GBEZOC5U4TVH7ZY5N3FLYHTCZSI6VFGTULG7PBITLF5ZEBPJXFT46YZM";

test("accountValueHistoryPath requests native USD valuation and accepts pre-2021 daily-cex-reference responses", () => {
  const path = accountValueHistoryPath(
    acct,
    Date.parse("2015-10-02T12:00:00Z"),
    3,
  );
  assert.ok(path);
  const url = new URL(path!, "https://example.test");
  assert.equal(url.searchParams.get("quote"), "USD");

  const parsed = parseAccountValueHistory(
    {
      account_id: acct,
      network: "pubnet",
      definition_version: "classic-account-value-v1",
      range: {
        from: "2015-09-30",
        to: "2015-10-03",
        timezone: "UTC",
        granularity: "day",
      },
      quote_asset: "USD",
      method: {
        holdings: "classic-account-balances",
        prices: "daily-cex-reference",
        max_price_carry_days: 7,
      },
      snapshot: {
        ledger: 65862889,
        closed_at: "2026-12-06T23:59:55Z",
        computed_at: "2026-12-07T00:00:00Z",
      },
      coverage: {
        status: "complete",
        gaps: [],
      },
      buckets: [
        {
          date: "2015-09-30",
          state: "complete",
          value: "0",
          priced_value: "0",
          balance_coverage: "complete",
          held_asset_count: 0,
          priced_asset_count: 0,
          carried_price_count: 0,
          oldest_price_date: null,
        },
        {
          date: "2015-10-01",
          state: "complete",
          value: "250.5",
          priced_value: "250.5",
          balance_coverage: "complete",
          held_asset_count: 1,
          priced_asset_count: 1,
          carried_price_count: 0,
          oldest_price_date: "2015-10-01",
        },
        {
          date: "2015-10-02",
          state: "complete",
          value: "251.25",
          priced_value: "251.25",
          balance_coverage: "complete",
          held_asset_count: 1,
          priced_asset_count: 1,
          carried_price_count: 0,
          oldest_price_date: "2015-10-02",
        },
      ],
    },
    { accountId: acct, from: "2015-09-30", to: "2015-10-03" },
  );

  assert.equal(parsed.quote_asset, "USD");
  assert.equal(parsed.method.prices, "daily-cex-reference");
  assert.equal(parsed.coverage.status, "complete");
  const summary = accountValueSummary(parsed);
  assert.equal(summary.valuedDays, 3);
  assert.equal(parsed.points[1].coordinate, 250.5);
  assert.equal(parsed.points[2].coordinate, 251.25);
});
