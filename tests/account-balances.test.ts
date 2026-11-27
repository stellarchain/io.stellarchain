import { test } from "node:test";
import assert from "node:assert/strict";
import { accountBalanceIdentity, formatAccountBalance } from "../src/lib/account-balances";

test("balances retain exact decimal precision, zeroes and missing data", () => {
  assert.equal(formatAccountBalance("9007199254740993.1234567"), "9,007,199,254,740,993.1234567");
  assert.equal(formatAccountBalance("0.0000001"), "0.0000001");
  assert.equal(formatAccountBalance("0.0000000"), "0");
  assert.equal(formatAccountBalance(undefined), "—");
  assert.equal(formatAccountBalance("NaN"), "—");
});
test("asset links preserve issuer identity and distinguish pool shares", () => {
  const a = accountBalanceIdentity({ asset_type: "credit_alphanum4", asset_code: "USD", asset_issuer: "GA", balance: "0" });
  const b = accountBalanceIdentity({ asset_type: "credit_alphanum4", asset_code: "USD", asset_issuer: "GB", balance: "1" });
  assert.notEqual(a.key, b.key);
  assert.equal(a.href, "/assets/USD%3AGA");
  assert.equal(accountBalanceIdentity({ asset_type: "native", balance: "2.01" }).href, "/assets/XLM");
  assert.equal(accountBalanceIdentity({ asset_type: "liquidity_pool_shares", liquidity_pool_id: "pool", balance: "3" }).href, "/liquidity-pools/pool");
});
