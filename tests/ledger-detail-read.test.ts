import assert from "node:assert/strict";
import { test } from "node:test";
import { isLedgerCloseRecord, isLedgerDetailRecord } from "../src/lib/ledger-detail-read";

const sequence = 65361580;
const detail = {
  sequence, hash: "c".repeat(64), paging_token: "280725848514887680",
  successful_transaction_count: 0, failed_transaction_count: 1, operation_count: 0,
  base_fee_in_stroops: 100, base_reserve_in_stroops: 5000000, protocol_version: 23,
};

test("a recorded ledger close needs an actual calendar time with a zone", () => {
  for (const closed_at of ["2026-02-30T00:00:00Z", "2026-11-07T23:25:42", "2026-11-07T23:25:42+99:00"]) {
    assert.equal(isLedgerCloseRecord({ sequence, closed_at }, sequence), false, closed_at);
    assert.equal(isLedgerDetailRecord({ ...detail, closed_at }, sequence), false, closed_at);
  }
});

test("valid recorded close times preserve the wire spelling and exact fractional precision", () => {
  for (const closed_at of ["2026-11-07T23:25:42Z", "2024-02-29T12:00:00.000100+02:00"]) {
    const record = { ...detail, closed_at };
    assert.equal(isLedgerCloseRecord(record, sequence), true);
    assert.equal(isLedgerDetailRecord(record, sequence), true);
    assert.equal(record.closed_at, closed_at);
  }
});
