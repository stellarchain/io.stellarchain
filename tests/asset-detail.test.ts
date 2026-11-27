import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assetPriceWindow,
  exactAssetAmount,
  assetDistribution,
} from "../src/lib/asset-detail-model";
import { USDC, type ChainAsset } from "../src/lib/explorer-discovery";

test("detail periods use calendar days, retain missing quotes, and preserve UTC years", () => {
  const quote = (timestamp: string, value?: string) => ({
    timestamp,
    complete: false,
    breakdown: value
      ? [{ base_asset: "native", counter_asset: USDC, value }]
      : [],
  });
  const points = assetPriceWindow(
    "native",
    [
      quote("2027-01-03T00:00:00Z"),
      quote("2027-01-01T00:00:00Z", "0.22"),
      quote("2026-12-27T00:00:00Z", "0.2"),
      quote("2026-12-20T00:00:00Z", "0.19"),
    ],
    7,
  );
  assert.equal(points.length, 7);
  assert.equal(points[0].date, "2026-12-28");
  assert.deepEqual(
    points.filter((p) => p.value !== null).map((p) => [p.date, p.value]),
    [["2027-01-01", 0.22]],
  );
  assert.equal(points.at(-1)?.value, null);
  assert.equal(points.at(-1)?.provisional, true);
});

test("exact displayed balances retain all seven decimal places above JS safe integers", () => {
  assert.equal(
    exactAssetAmount("9007199254740993.0000002"),
    "9,007,199,254,740,993.0000002",
  );
  assert.equal(exactAssetAmount("0.0000001"), "0.0000001");
  assert.equal(exactAssetAmount(undefined), "—");
});

test("supply distribution does not turn missing balances into zero or claim a known share", () => {
  const asset = {
    balances: {
      authorized: "100.0000001",
      unauthorized: "0",
      authorized_to_maintain_liabilities: "0",
    },
    contracts_amount: undefined,
    liquidity_pools_amount: "0",
    claimable_balances_amount: "0",
  } as unknown as ChainAsset;
  const distribution = assetDistribution(asset);
  assert.equal(
    distribution.find((row) => row.label === "Smart contracts")?.value,
    null,
  );
  assert.equal(
    distribution.find((row) => row.label === "Accounts")?.value,
    "100.0000001",
  );
  assert.ok(distribution.every((row) => row.share === null));
});
