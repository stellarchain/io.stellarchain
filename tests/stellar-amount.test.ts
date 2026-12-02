import assert from "node:assert/strict";
import { test } from "node:test";
import { formatStellarAmount, isClassicLedgerAmount, parseClassicLedgerAmount, parseStellarAmount, parseUnsignedStellarAmount } from "../src/lib/stellar-amount";

test("signed Stellar decimal amounts retain exact stroops", () => {
  assert.equal(parseStellarAmount("-0.0000001"), BigInt(-1));
  assert.equal(parseStellarAmount("-000.0000000"), BigInt(0));
  assert.equal(parseStellarAmount("9007199254740993.0000001"), BigInt("90071992547409930000001"));
  for (const invalid of ["+1", "1.", "1e-7", "1.00000001", " 1", "1\n"]) {
    assert.equal(parseStellarAmount(invalid), null, JSON.stringify(invalid));
  }
});

test("amounts are read exactly in stroops, and anything else is not read at all", () => {
  assert.equal(parseUnsignedStellarAmount("0.0000001"), BigInt(1));
  assert.equal(parseUnsignedStellarAmount("0.01"), BigInt(100_000));
  assert.equal(parseUnsignedStellarAmount("42049.2719926"), BigInt("420492719926"));
  assert.equal(parseUnsignedStellarAmount("000.0000001"), BigInt(1));
  for (const bad of [undefined, "", "-1", "-0.0000000", "1e-7", "0.00000001", "1,5", " 1"]) assert.equal(parseUnsignedStellarAmount(bad), null, String(bad));
});

test("single Classic amounts keep the int64 boundary while general amount conversion stays unbounded", () => {
  assert.equal(parseClassicLedgerAmount("922337203685.4775807"), BigInt("9223372036854775807"));
  assert.equal(parseClassicLedgerAmount("000922337203685.4775806"), BigInt("9223372036854775806"));
  assert.equal(parseClassicLedgerAmount("000.0"), BigInt(0));
  for (const invalid of [null, 0, "-0", "1.00000001", "1e1", "922337203685.4775808", "1000000000000"]) {
    assert.equal(isClassicLedgerAmount(invalid), false, String(invalid));
  }
  assert.equal(parseUnsignedStellarAmount("922337203685.4775808"), BigInt("9223372036854775808"));
});

test("stroop counts print as exact seven-decimal amounts", () => {
  assert.equal(formatStellarAmount(BigInt(0)), "0.0000000");
  assert.equal(formatStellarAmount(BigInt(1)), "0.0000001");
  assert.equal(formatStellarAmount(BigInt(-1)), "-0.0000001");
  assert.equal(formatStellarAmount(BigInt("9223372036854775807")), "922337203685.4775807");
});
