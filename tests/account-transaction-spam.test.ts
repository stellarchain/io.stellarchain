import assert from "node:assert/strict";
import { test } from "node:test";
import { accountTransactionSpam } from "../src/lib/account-transaction-spam";
import type { EvidenceOperation, EvidenceTransaction } from "../src/lib/transaction-evidence";

const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const sender = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const closeTime = "2026-11-07T23:25:42Z";
const ledger = 65361580;
const context = { account, flagged: () => false };

function parent(order: number, count = 1, sequence = ledger): EvidenceTransaction {
  const token = (BigInt(sequence) << BigInt(32)) + (BigInt(order) << BigInt(12));
  const hash = token.toString(16).padStart(64, "0");
  return { id: hash, hash, paging_token: String(token), ledger: sequence, source_account: sender,
    operation_count: count, created_at: closeTime, successful: true, fee_charged: "100" };
}

function payment(transaction: EvidenceTransaction, position: number, amount: string): EvidenceOperation {
  const id = String(BigInt(transaction.paging_token) + BigInt(position));
  return { id, paging_token: id, transaction_hash: transaction.hash, type: "payment",
    source_account: sender, from: sender, to: account, created_at: closeTime, amount, asset_type: "native" };
}

test("an exhausted Activity window only covers through its proven head", () => {
  const old = parent(2), latest = parent(3);
  const rows = [payment(old, 1, "1")];
  const unpinned = { rows, hasMore: false };
  assert.deepEqual([...accountTransactionSpam([latest, old], unpinned, context).values()], ["head", null]);
  const reportedEdge = { ...unpinned, headCoverage: { from: 3, through: ledger } };
  assert.deepEqual([...accountTransactionSpam([latest, old], reportedEdge, context).values()], ["head", null]);
  const covered = { ...unpinned, headCoverage: { from: 3, through: ledger + 1 } };
  assert.deepEqual([...accountTransactionSpam([latest, old], covered, context).values()], [null, null]);
  const refreshed = { ...unpinned, rows: [payment(latest, 1, "0.0000001"), ...rows] };
  assert.deepEqual([...accountTransactionSpam([latest, old], refreshed, context).values()], ["dust", null]);
});

test("a dust-only prefix at a page boundary waits for the rest of the parent", () => {
  const transaction = parent(3, 2);
  const dust = payment(transaction, 2, "0.0000001");
  const checking = { rows: [dust], hasMore: true };
  assert.equal(accountTransactionSpam([transaction], checking, context).get(transaction.hash), "older");
  const clean = { ...checking, rows: [dust, payment(transaction, 1, "10")] };
  assert.equal(accountTransactionSpam([transaction], clean, context).get(transaction.hash), null);
  const allDust = { ...checking, rows: [dust, payment(transaction, 1, "0.0000001")] };
  assert.equal(accountTransactionSpam([transaction], allDust, context).get(transaction.hash), "dust");
});

test("the fee payer can read its own rows even with no participant operation", () => {
  const transaction = { ...parent(3), fee_account: account };
  assert.equal(accountTransactionSpam([transaction], undefined, context).get(transaction.hash), null);
  const activity = { rows: [payment(transaction, 1, "0.0000001")], hasMore: false };
  assert.equal(accountTransactionSpam([transaction], activity, context).get(transaction.hash), null);
});

test("a known archive gap cannot turn missing actions into a clean result", () => {
  const unknown = parent(2), latest = parent(3);
  const activity = { rows: [payment(latest, 1, "1")], hasMore: false, reportsGaps: true };
  assert.deepEqual([...accountTransactionSpam([latest, unknown], activity, context).values()], [null, "unverified"]);
});

test("a response with a contradictory parent ledger cannot use a legacy row as evidence", () => {
  const source = parent(3);
  const transaction = { ...source, ledger: ledger + 1 };
  const row = { ...payment(source, 1, "0.0000001"), id: "8", paging_token: "opaque" };
  const activity = { rows: [row], hasMore: false };
  assert.equal(accountTransactionSpam([transaction], activity, context).get(transaction.hash), "unverified");
});

test("an unterminated page can carry rows older than the certified archive", () => {
  const recent = parent(4, 1, ledger + 1), unknown = parent(3), older = parent(2, 1, ledger - 1);
  const activity = { rows: [payment(recent, 1, "1"), payment(older, 1, "1")], hasMore: true,
    headCoverage: { from: ledger + 1, through: ledger + 2 } };
  assert.equal(accountTransactionSpam([unknown], activity, context).get(unknown.hash), "unverified");
});
