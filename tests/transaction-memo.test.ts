import { test } from "node:test";
import assert from "node:assert/strict";
import { memoReading } from "../src/lib/transaction-memo";

test("a record that says memo_type none has no memo", () => {
  assert.deepEqual(memoReading("none", undefined), { state: "none" });
  assert.deepEqual(memoReading("none", ""), { state: "none" });
});

test("a record without memo_type leaves the memo unknown, never none", () => {
  for (const type of [undefined, null, "", 0, {}]) {
    assert.deepEqual(memoReading(type, undefined), { state: "unavailable" });
    assert.deepEqual(memoReading(type, null), { state: "unavailable" });
    assert.deepEqual(memoReading(type, ""), { state: "unavailable" });
  }
});

test("a typed memo keeps its exact value and type", () => {
  assert.deepEqual(memoReading("text", "invoice 42"), { state: "present", value: "invoice 42", type: "text" });
  assert.deepEqual(memoReading("id", "18446744073709551615"), { state: "present", value: "18446744073709551615", type: "id" });
  assert.deepEqual(memoReading("hash", "q83vEjRWeJA="), { state: "present", value: "q83vEjRWeJA=", type: "hash" });
});

test("a typed memo whose value is missing is present with an unavailable value", () => {
  assert.deepEqual(memoReading("text", undefined), { state: "present", value: null, type: "text" });
  assert.deepEqual(memoReading("return", 7), { state: "present", value: null, type: "return" });
});

test("a memo value without a type is shown with its type unavailable", () => {
  assert.deepEqual(memoReading(undefined, "invoice 42"), { state: "present", value: "invoice 42", type: null });
});
