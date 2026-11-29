import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeAccountOperations } from "../src/lib/account-activity";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";
const op = (id: string, at: string): EvidenceOperation => ({
  id,
  paging_token: id,
  type: "payment",
  source_account: "source",
  transaction_hash: id,
  transaction_successful: true,
  created_at: at,
});

test("account pagination merges exact operation IDs in descending order without duplicate rows", () => {
  const a = op("9007199254740993", "2026-11-03T10:00:00Z"),
    b = op("9007199254740994", "2026-11-03T10:01:00Z");
  assert.deepEqual(
    mergeAccountOperations([[a], [{ ...a, transaction_successful: false }, b]]),
    [b, a],
  );
});

test("account pagination keeps older operations beyond one thousand loaded rows", () => {
  const rows = Array.from({ length: 1001 }, (_, index) => op(String(1001 - index), "2026-11-03T08:00:00Z"));
  assert.deepEqual(mergeAccountOperations([rows.slice(0, 1000), rows.slice(999)]), rows);
});
