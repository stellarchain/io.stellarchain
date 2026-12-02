import assert from "node:assert/strict";
import { test } from "node:test";
import { operationDetailId } from "../src/lib/operation-toid";
import { isOperationDetailRecord, isOperationParentRecord, parseOperationDetail } from "../src/lib/operation-detail-read";

const id = "9007199254740993";
const source = "GC4DMGR7ZYSUEA6XI2BK5ZDFBKBH4JHQVZD5RFG655VR2ZMIVSDMXEA7";
const operation = { id, paging_token: id, type: "future_stellar_action", source_account: source,
  created_at: "2026-11-27T21:08:57.00001+02:00", transaction_hash: "a".repeat(64),
  exact_data: { cursor: id, amount: "1.0000001", enabled: false, missing: null } };

test("operation detail IDs compare exact positive decimal identities rather than TOID lanes", () => {
  assert.equal(operationDetailId("000" + id), id);
  assert.equal(operationDetailId("1"), "1");
  assert.equal(operationDetailId("0".repeat(20) + id), id);
  assert.equal(operationDetailId("18446744073709551615"), "18446744073709551615");
  for (const value of [0, Number(id), "0", "000", "1e4", "+1", "18446744073709551616", "9".repeat(21)]) assert.equal(operationDetailId(value), null);
  assert.equal(isOperationDetailRecord({ ...operation, id: "9007199254740992" }, id), false);
});

test("immutable detail rejects identity and minimum shape conflicts and returns the original record", () => {
  const raw = { ...operation, id: "0" + id };
  assert.equal(parseOperationDetail(raw, "00" + id), raw);
  assert.equal(parseOperationDetail({ ...operation, paging_token: undefined }, id).transaction_successful, undefined);
  for (const row of [
    { ...operation, id: Number(id) },
    { ...operation, paging_token: "9007199254740992" },
    { ...operation, paging_token: Number(id) },
    { ...operation, transaction_hash: "invalid" },
    { ...operation, transaction_successful: "false" },
    { ...operation, type: 23 },
    { ...operation, source_account: [] },
    { ...operation, created_at: "2026-02-30T00:00:00Z" },
  ]) assert.throws(() => parseOperationDetail(row, id), /valid record for this operation/);
});

test("effect parent only needs a verified operation identity and supporting hash", () => {
  const parent = { id: "0" + id, transaction_hash: operation.transaction_hash };
  assert.equal(isOperationParentRecord(parent, id), true);
  assert.equal(isOperationDetailRecord(parent, id), false);
  assert.equal(isOperationParentRecord({ ...parent, paging_token: "9007199254740992" }, id), false);
  assert.equal(isOperationParentRecord({ ...parent, transaction_hash: "invalid" }, id), false);
});
