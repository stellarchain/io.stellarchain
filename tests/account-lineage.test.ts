import assert from "node:assert/strict";
import { test } from "node:test";
import { accountOrigin, createdAgain, earliestRecord, ledgerOfToken, sequenceLedger, type LineageOperation } from "../src/lib/account-lineage";

const ACCOUNT = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const FUNDER = "GBAMSPIE6NRUVRV4ZIPI2ZFR3NAIAIXQHGCMVLPSVQCM46IPWTHEVOID";
const HASH = "f0fc6ff79bb0ecd1b0b297edfb0907279b9bac40221b7975fd38654dfb4e080f";
// The account's real creating operation on mainnet.
const creation: LineageOperation = {
  id: "114272277834805249", paging_token: "114272277834805249", transaction_successful: true, source_account: FUNDER, type: "create_account",
  created_at: "2019-11-02T21:28:20Z", transaction_hash: HASH, starting_balance: "2.0000000", funder: FUNDER, account: ACCOUNT,
};
// A sequence number as the network assigns it: the creation ledger in the high 32 bits, then one per transaction.
const sequenceAt = (ledger: number, transactions = 0) => ((BigInt(ledger) << BigInt(32)) + BigInt(transactions)).toString();

test("the earliest operation names the creator, the time, the starting balance and the transaction", () => {
  assert.deepEqual(accountOrigin(ACCOUNT, creation), { status: "created", funder: FUNDER, at: "2019-11-02T21:28:20Z", startingBalance: "2.0000000", transaction: HASH, ledger: 26606088 });
  // Without a `funder` field the operation's source is the funder.
  const origin = accountOrigin(ACCOUNT, { ...creation, funder: undefined });
  assert.equal(origin.status === "created" && origin.funder, FUNDER);
});

test("no creator is named unless the record states this account's creation", () => {
  assert.deepEqual(accountOrigin(ACCOUNT, undefined), { status: "unavailable", reason: "empty" });
  const unavailable = { status: "unavailable", reason: "not-creation" };
  assert.deepEqual(accountOrigin(ACCOUNT, { type: "payment", source_account: FUNDER, created_at: "2025-11-17T06:31:02Z", transaction_hash: HASH }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, account: FUNDER }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, transaction_successful: false }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, funder: "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA" }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, funder: undefined, source_account: undefined }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, starting_balance: "lots" }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, transaction_hash: undefined }), unavailable);
  assert.deepEqual(accountOrigin(ACCOUNT, { ...creation, transaction_hash: "../../accounts" }), unavailable);
});

test("the earliest recorded operation is reported as it is, when it is well formed", () => {
  assert.deepEqual(earliestRecord({ type: "payment", created_at: "2025-10-15T09:00:00Z", transaction_hash: HASH }), { type: "payment", at: "2025-10-15T09:00:00Z", transaction: HASH });
  assert.equal(earliestRecord(undefined), null);
  assert.equal(earliestRecord({ type: "payment", transaction_hash: HASH }), null);
  assert.equal(earliestRecord({ type: "Payment <b>", created_at: "2025-10-15T09:00:00Z", transaction_hash: HASH }), null);
  assert.equal(earliestRecord({ type: "payment", created_at: "2025-10-15T09:00:00Z", transaction_hash: "javascript:alert(1)" }), null);
});

test("an operation's paging token gives its ledger", () => {
  assert.equal(ledgerOfToken("114272277834805249"), 26606088);
  assert.equal(ledgerOfToken(undefined), null);
  assert.equal(ledgerOfToken("abc"), null);
  assert.equal(ledgerOfToken("12"), null);
  const origin = accountOrigin(ACCOUNT, { ...creation, paging_token: undefined });
  assert.equal(origin.status === "created" && origin.ledger, 26606088);
});

test("a sequence number gives the ledger it started from", () => {
  assert.equal(sequenceLedger(sequenceAt(26606088)), 26606088);
  assert.equal(sequenceLedger(sequenceAt(26606088, 4821)), 26606088);
  assert.equal(sequenceLedger("0"), null);
  assert.equal(sequenceLedger("412"), null);
  assert.equal(sequenceLedger(undefined), null);
  assert.equal(sequenceLedger("-5"), null);
});

test("an account whose sequence starts after its first creation was created again or bumped", () => {
  const origin = accountOrigin(ACCOUNT, creation);
  assert.equal(createdAgain(origin, sequenceAt(26606088, 17)), false);
  assert.equal(createdAgain(origin, sequenceAt(53048917)), true);
  // Nothing to compare: a removed account has no sequence, and an origin may have no ledger.
  assert.equal(createdAgain(origin, undefined), false);
  assert.equal(createdAgain(origin, "0"), false);
  assert.equal(createdAgain({ status: "unavailable", reason: "not-creation" }, sequenceAt(53048917)), false);
  assert.equal(createdAgain(accountOrigin(ACCOUNT, { ...creation, id: undefined, paging_token: undefined }), sequenceAt(53048917)), false);
});
