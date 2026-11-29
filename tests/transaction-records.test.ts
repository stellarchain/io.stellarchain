import { test } from "node:test";
import assert from "node:assert/strict";
import * as records from "../src/lib/transaction-records";

const hash = "a".repeat(64),
  source = "G" + "A".repeat(55);
const transaction = (overrides = {}) => ({
  hash,
  source_account: source,
  ledger: 123,
  operation_count: 1,
  successful: true,
  created_at: "2026-11-07T20:00:00Z",
  paging_token: "1000",
  ...overrides,
});
const operation = (overrides = {}) => ({
  id: "1001",
  paging_token: "1001",
  type: "payment",
  source_account: source,
  transaction_hash: hash,
  transaction_successful: true,
  created_at: "2026-11-07T20:00:00Z",
  amount: "12.0000001",
  asset_type: "native",
  transaction: transaction(),
  ...overrides,
});

test("joined operation pages produce one complete transaction per hash, across page boundaries", () => {
  assert.equal(typeof records.projectTransactionRecords, "function");
  const a = operation({ transaction: transaction({ operation_count: 2 }) });
  const b = operation({
    id: "1002",
    paging_token: "1002",
    type: "change_trust",
    transaction: transaction({ operation_count: 2 }),
  });
  assert.equal(records.projectTransactionRecords([a]).rows.length, 0);
  assert.equal(records.projectTransactionRecords([a]).incomplete, 1);
  const model = records.projectTransactionRecords([b, a, a]);
  assert.equal(model.rows.length, 1);
  assert.equal(model.rows[0].operationCount, 2);
  assert.equal(model.rows[0].operations[0].id, "1001");
  assert.equal(model.rows[0].first.label, "Payment");
  assert.equal(model.rows[0].amount, null);
  assert.equal(model.incomplete, 0);
});

test("missing joins and conflicting parent identities never become plausible transaction summaries", () => {
  assert.equal(typeof records.parseTransactionRecordPage, "function");
  assert.throws(
    () =>
      records.parseTransactionRecordPage({
        _embedded: { records: [{ ...operation(), transaction: undefined }] },
      }),
    /transaction/i,
  );
  assert.doesNotThrow(() =>
    records.parseTransactionRecordPage({ _embedded: { records: [] } }),
  );
  assert.equal(
    records.projectTransactionRecords([
      operation({ transaction: transaction({ hash: "b".repeat(64) }) }),
    ]).rows.length,
    0,
  );
  const a = operation({ transaction: transaction({ operation_count: 2 }) });
  const b = operation({
    id: "1002",
    transaction: transaction({
      operation_count: 2,
      source_account: "G" + "B".repeat(55),
    }),
  });
  assert.equal(records.projectTransactionRecords([a, b]).rows.length, 0);
});

test("amounts retain exact asset identity and distinguish offer sizes and reported balance changes", () => {
  const issuer = "G" + "B".repeat(55);
  let row = records.projectTransactionRecords([
    operation({
      asset_type: "credit_alphanum4",
      asset_code: "USDC",
      asset_issuer: issuer,
    }),
  ]).rows[0];
  assert.equal(row.amount?.asset, "USDC:" + issuer);
  assert.equal(row.amount?.value, "12.0000001");
  row = records.projectTransactionRecords([
    operation({ type: "manage_buy_offer", buying_asset_type: "native" }),
  ]).rows[0];
  assert.equal(row.amount?.kind, "Offer size");
  assert.equal(row.amount?.asset, "native");
  row = records.projectTransactionRecords([
    operation({
      type: "invoke_host_function",
      asset_balance_changes: [
        { type: "transfer", amount: "1.0000001", asset_type: "native" },
        {
          type: "transfer",
          amount: "20",
          asset_type: "credit_alphanum4",
          asset_code: "USDC",
          asset_issuer: issuer,
        },
      ],
    }),
  ]).rows[0];
  assert.equal(row.amount?.kind, "Reported balance change");
  assert.equal(row.amount?.additional, 1);
  assert.equal(
    records.projectTransactionRecords([
      operation({ asset_type: "credit_alphanum4", asset_code: "USDC" }),
    ]).rows[0].amount,
    null,
  );
});

test("transaction amounts keep their own canonical spelling and length limit", () => {
  for (const amount of ["01", "01.5", "0.00000001", "9".repeat(41)]) {
    assert.equal(records.projectTransactionRecords([operation({ amount })]).rows[0].amount, null);
  }
  const amount = "9".repeat(40);
  assert.equal(records.projectTransactionRecords([operation({ amount })]).rows[0].amount?.value, amount);
});

test("category and exact-type filters match any action in a complete transaction", () => {
  const a = operation({ transaction: transaction({ operation_count: 2 }) });
  const b = operation({
    id: "1002",
    type: "manage_sell_offer",
    transaction: transaction({ operation_count: 2 }),
  });
  const row = records.projectTransactionRecords([a, b]).rows[0];
  assert.equal(
    records.transactionRecordMatches(row, { category: "payments" }),
    true,
  );
  assert.equal(
    records.transactionRecordMatches(row, { category: "trading" }),
    true,
  );
  assert.equal(
    records.transactionRecordMatches(row, {
      category: "payments",
      types: ["manage_sell_offer"],
    }),
    false,
  );
  assert.equal(
    records.transactionRecordMatches(row, { category: "all", types: [] }),
    false,
  );
  assert.equal(
    records.transactionRecordMatches(row, { category: "failed" }),
    false,
  );
  const failed = records.projectTransactionRecords([
    operation({
      transaction_successful: false,
      transaction: transaction({ successful: false }),
    }),
  ]).rows[0];
  assert.equal(
    records.transactionRecordMatches(failed, { category: "failed" }),
    true,
  );
  assert.equal(
    records.transactionRecordMatches(failed, { hideFailed: true }),
    false,
  );
});

test("dust uses exact positive transfer amounts and never hides zeroes, offers or unknown actions", () => {
  assert.equal(typeof records.transactionRecordIsDust, "function");
  const row = (overrides = {}) =>
    records.projectTransactionRecords([operation(overrides)]).rows[0];
  assert.equal(
    records.transactionRecordIsDust(row({ amount: "0.0000999" })),
    true,
  );
  assert.equal(
    records.transactionRecordIsDust(row({ amount: "0.0001000" })),
    false,
  );
  assert.equal(records.transactionRecordIsDust(row({ amount: "0" })), false);
  assert.equal(
    records.transactionRecordIsDust(
      row({
        type: "manage_sell_offer",
        selling_asset_type: "native",
        amount: "0.0000001",
      }),
    ),
    false,
  );
  assert.equal(
    records.transactionRecordIsDust(
      row({ type: "future_unknown", amount: "0.0000001" }),
    ),
    false,
  );
});

test("newest-first ordering uses exact parent cursors and keeps failed amounts explicitly attempted", () => {
  const older = operation({
    transaction_successful: false,
    transaction: transaction({
      successful: false,
      paging_token: "9007199254740992",
    }),
  });
  const newer = operation({
    id: "1002",
    transaction_hash: "b".repeat(64),
    transaction: transaction({
      hash: "b".repeat(64),
      paging_token: "9007199254740993",
    }),
  });
  const rows = records.projectTransactionRecords([older, newer]).rows;
  assert.equal(rows[0].hash, "b".repeat(64));
  assert.equal(rows[1].amount?.attempted, true);
});
