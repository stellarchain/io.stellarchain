// An address with no account now is described by what was read: the newest
// operation that names it. Nothing read here shows an address was never funded.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readMissingAccountEvidence } from "../src/lib/account-detail-read";

const OWNER = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const OTHER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const HASH = "a".repeat(64);
const at = "2026-11-07T23:25:42Z";
const page = (...records: unknown[]) => ({ _embedded: { records } });
const merge = { type: "account_merge", account: OWNER, into: OTHER, created_at: at, transaction_hash: HASH };

test("the account's own merge is read as a merge, with where and when", () => {
  assert.deepEqual(readMissingAccountEvidence(page(merge), OWNER), { kind: "merged", into: OTHER, at, transaction: HASH });
});

test("an empty page proves only that no operation was returned", () => {
  // A never-funded address and one whose history is not held look the same here.
  assert.deepEqual(readMissingAccountEvidence(page(), OWNER), { kind: "unrecorded" });
});

test("an operation that merely names the address is not its merge", () => {
  // Another account merged into this address: this address received funds, it did not merge.
  assert.deepEqual(
    readMissingAccountEvidence(page({ ...merge, account: OTHER, into: OWNER }), OWNER),
    { kind: "named", at, transaction: HASH },
  );
  // A payment, or any other operation, shows the address was named and nothing about how an account ended.
  assert.deepEqual(
    readMissingAccountEvidence(page({ type: "payment", from: OTHER, to: OWNER, created_at: at, transaction_hash: HASH }), OWNER),
    { kind: "named", at, transaction: HASH },
  );
});

test("a merge in a failed transaction is not a merge", () => {
  assert.deepEqual(readMissingAccountEvidence(page({ ...merge, transaction_successful: false }), OWNER), { kind: "named", at, transaction: HASH });
  assert.equal(readMissingAccountEvidence(page({ ...merge, transaction_successful: true }), OWNER).kind, "merged");
});

test("a merge without a usable destination claims no destination", () => {
  for (const into of [undefined, null, "", "GABC", 7]) {
    assert.deepEqual(readMissingAccountEvidence(page({ ...merge, into }), OWNER), { kind: "named", at, transaction: HASH });
  }
});

test("only the newest operation is read", () => {
  const newer = { type: "payment", from: OTHER, to: OWNER, created_at: "2026-11-08T00:00:00Z", transaction_hash: "b".repeat(64) };
  assert.equal(readMissingAccountEvidence(page(newer, merge), OWNER).kind, "named");
});

test("a response that is not an operations page is rejected, not read as 'no history'", () => {
  for (const invalid of [null, undefined, "", [], {}, { _embedded: {} }, { _embedded: { records: null } }, { _embedded: { records: {} } }]) {
    assert.throws(() => readMissingAccountEvidence(invalid, OWNER), /valid operations page/);
  }
});

test("an operation missing its type, time or transaction is rejected", () => {
  for (const broken of [
    null, "payment", { ...merge, type: undefined }, { ...merge, created_at: undefined }, { ...merge, created_at: "soon" },
    { ...merge, transaction_hash: undefined }, { ...merge, transaction_hash: "" },
  ]) {
    assert.throws(() => readMissingAccountEvidence(page(broken), OWNER), /valid operations page/);
  }
});
