import { test } from "node:test";
import assert from "node:assert/strict";
import { valueAccountBalances } from "../src/lib/account-balances";
import { USDC } from "../src/lib/explorer-discovery";

test("allocation excludes unpriced assets and uses one quote currency", () => {
  const [code, issuer] = USDC.split(":");
  const model = valueAccountBalances([
    { asset_type: "native", balance: "2.0000000" },
    { asset_type: "credit_alphanum4", asset_code: code, asset_issuer: issuer, balance: "1.5000000" },
    { asset_type: "credit_alphanum4", asset_code: "UNKNOWN", asset_issuer: "GISSUER", balance: "900.0000000" },
  ], [{ base_asset: "native", counter_asset: USDC, value: "0.25" }]);
  assert.equal(model.rows.length, 3);
  assert.equal(model.totalUnits, BigInt("2000000000000000000"));
  assert.equal(model.pricedCount, 2);
  assert.equal(model.rows.find((r) => r.name === "XLM")?.basisPoints, 2500);
  assert.equal(model.rows.find((r) => r.name === "UNKNOWN")?.valueUnits, null);
});
test("estimated quote multiplication retains large exact blockchain quantities", () => {
  const model = valueAccountBalances([{ asset_type: "native", balance: "900719925474.1234567" }], [{ base_asset: "native", counter_asset: USDC, value: "1" }]);
  assert.equal(model.totalUnits, BigInt("900719925474123456700000000000"));
  assert.equal(model.rows[0].basisPoints, 10000);
});
test("rounded allocation percentages reconcile to the full priced total", () => {
  const model = valueAccountBalances([
    { asset_type: "native", balance: "1" },
    { asset_type: "credit_alphanum4", asset_code: "A", asset_issuer: "GA", balance: "1" },
    { asset_type: "credit_alphanum4", asset_code: "B", asset_issuer: "GB", balance: "1" },
  ], ["native", "A:GA", "B:GB"].map((asset) => ({ base_asset: asset, counter_asset: USDC, value: "1" })));
  assert.equal(model.rows.reduce((sum, row) => sum + (row.basisPoints ?? 0), 0), 10000);
});
