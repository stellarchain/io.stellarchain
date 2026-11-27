import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesResult } from "../src/lib/record-filters";

test("result filters require explicit boolean outcomes", () => {
  assert.equal(matchesResult(true, "success"), true);
  assert.equal(matchesResult(false, "success"), false);
  assert.equal(matchesResult(false, "failed"), true);
  assert.equal(matchesResult(true, "failed"), false);
  for (const value of [undefined, null, 0, 1, "false", "true", {}]) {
    assert.equal(matchesResult(value, "success"), false);
    assert.equal(matchesResult(value, "failed"), false);
  }
});

test("all and unrecognized result filters retain unknown outcomes", () => {
  for (const value of [true, false, undefined, null, "false"]) {
    assert.equal(matchesResult(value, "all"), true);
    assert.equal(matchesResult(value, "unsupported"), true);
  }
});
