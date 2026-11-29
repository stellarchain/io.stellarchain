import assert from "node:assert/strict";
import { test } from "node:test";
import { operationPosition, parseOperationToid } from "../src/lib/operation-toid";

test("operation TOIDs keep signed identity and recover ledger and position without rounding", () => {
  const cases = [
    { id: "4294967297", ledger: 1, position: 1 },
    { id: "4294967296000001", ledger: 1000000, position: 1 },
    { id: "42949672960000001", ledger: 10000000, position: 1 },
    { id: "282197038023131138", ledger: 65704118, position: 2 },
    { id: "9223372036854775807", ledger: 2147483647, position: 4095 },
  ];
  for (const expected of cases) assert.deepEqual(parseOperationToid(expected.id), expected);
  assert.deepEqual(parseOperationToid("0282197038023131138"), cases[3]);
});

test("operation TOIDs reject empty or out-of-range components before becoming evidence", () => {
  for (const id of [
    "", "0", "1", "4294967295", "4294967296", "9223372036854775808",
    "9223372036854775809", "09223372036854775807", "18446744073709551615",
    "-4294967297", "+4294967297", " 4294967297 ", "4294967297.0", "1e18",
  ]) assert.equal(parseOperationToid(id), null, id);
});

test("display position preserves numeric aliases without accepting them as signed TOIDs", () => {
  for (const [id, position] of [
    ["1", 1],
    ["000000000000000000000000000001", 1],
    ["09223372036854775807", 4095],
    ["9223372036854775809", 1],
    ["18446744073709551615", 4095],
    ["4294967296", null],
    ["0", null],
    ["-1", null],
    ["1e18", null],
  ] as const) assert.equal(operationPosition(id), position, id);
});
