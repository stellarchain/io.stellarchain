import assert from "node:assert/strict";
import { test } from "node:test";
import { operationTag, operationTitle } from "../src/lib/entity-breakdown";
import { counted, fieldLabel, relativeTime, utcDateTime } from "../src/lib/stellar-model";

// Requirements:
// 1. An age reads in one short unit: seconds, minutes, hours, then days up to two months, then months, then years.
//    A timestamp in the future reads "just now", never a negative age.
// 2. An exact time is written one way everywhere: "18 Nov 2026, 14:30:47 UTC", in UTC whatever the reader's zone;
//    an unreadable timestamp says it is unavailable.
// 3. A raw record field reads as a sentence-case label, with acronyms kept whole.
// 4. Every operation type has a short row tag; types without one fall back to the full title.
// 5. A count takes its noun in the right number, and an irregular plural can be given.

const NOW = Date.parse("2026-11-28T12:00:00Z");
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const DAY = 86400;

test("an age reads in one short unit, from seconds to years", () => {
  assert.equal(relativeTime(ago(0), NOW), "just now");
  assert.equal(relativeTime(ago(59), NOW), "59s ago");
  assert.equal(relativeTime(ago(60), NOW), "1m ago");
  assert.equal(relativeTime(ago(3599), NOW), "59m ago");
  assert.equal(relativeTime(ago(3600), NOW), "1h ago");
  assert.equal(relativeTime(ago(DAY - 1), NOW), "23h ago");
  assert.equal(relativeTime(ago(DAY), NOW), "1d ago");
  assert.equal(relativeTime(ago(59 * DAY), NOW), "59d ago");
  assert.equal(relativeTime(ago(60 * DAY), NOW), "1mo ago");
  assert.equal(relativeTime(ago(364 * DAY), NOW), "11mo ago");
  assert.equal(relativeTime(ago(366 * DAY), NOW), "1y ago");
  // The screenshot's 1471 days: four years, not a count of days.
  assert.equal(relativeTime(ago(1471 * DAY), NOW), "4y ago");
});

test("a timestamp ahead of the clock reads just now", () => {
  assert.equal(relativeTime(new Date(NOW + 5000).toISOString(), NOW), "just now");
});

test("an exact time is written in UTC, one way", () => {
  assert.equal(utcDateTime("2026-11-18T14:30:47Z"), "18 Nov 2026, 14:30:47 UTC");
  // An offset timestamp is converted, not printed in its own zone.
  assert.equal(utcDateTime("2026-11-18T23:30:47-02:00"), "19 Nov 2026, 01:30:47 UTC");
  assert.equal(utcDateTime(Date.parse("2026-01-02T03:04:05Z")), "02 Jan 2026, 03:04:05 UTC");
  assert.equal(utcDateTime("not a time"), "Unavailable");
});

test("raw field names read as sentence-case labels", () => {
  assert.equal(fieldLabel("asset_type"), "Asset type");
  assert.equal(fieldLabel("starting_balance"), "Starting balance");
  assert.equal(fieldLabel("hostFunction"), "Host function");
  assert.equal(fieldLabel("balance_id"), "Balance ID");
  assert.equal(fieldLabel("extend_to_ttl"), "Extend to TTL");
  assert.equal(fieldLabel("price_r"), "Price r");
  assert.equal(fieldLabel("to"), "To");
  assert.equal(fieldLabel(""), "");
});

test("every operation type has a short tag, and unknown types fall back to their title", () => {
  const types = [
    "create_account", "payment", "path_payment_strict_receive", "path_payment_strict_send", "manage_sell_offer",
    "manage_buy_offer", "create_passive_sell_offer", "set_options", "change_trust", "allow_trust", "account_merge",
    "inflation", "manage_data", "bump_sequence", "create_claimable_balance", "claim_claimable_balance",
    "begin_sponsoring_future_reserves", "end_sponsoring_future_reserves", "revoke_sponsorship", "clawback",
    "clawback_claimable_balance", "set_trust_line_flags", "liquidity_pool_deposit", "liquidity_pool_withdraw",
    "invoke_host_function", "extend_footprint_ttl", "restore_footprint",
  ];
  // "Passive offer" is the longest tag; the column is sized to it.
  for (const type of types) assert.ok(operationTag(type).length <= 13, `${type}: ${operationTag(type)}`);
  assert.equal(operationTag("create_account"), "New account");
  assert.equal(operationTag("payment"), "Payment");
  assert.equal(operationTag("invoke_host_function"), "Invoke");
  assert.equal(operationTag("future_operation"), operationTitle("future_operation"));
});

test("a count takes its noun in the right number", () => {
  assert.equal(counted(1, "matching transaction"), "1 matching transaction");
  assert.equal(counted(0, "matching transaction"), "0 matching transactions");
  assert.equal(counted(2048, "matching transaction"), "2,048 matching transactions");
  assert.equal(counted(3, "address", "addresses"), "3 addresses");
  assert.equal(counted(1, "address", "addresses"), "1 address");
});
