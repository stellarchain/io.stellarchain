import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Asset, Keypair, StrKey, xdr } from "@stellar/stellar-sdk/base";
import * as detail from "../src/lib/transaction-detail-model";
import { decodeEnvelopeDetails } from "../src/lib/envelope-details";

const tx = JSON.parse(
  readFileSync(
    new URL("./fixtures/transaction-work-fee-bump.json", import.meta.url),
    "utf8",
  ),
);
const a = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1)).publicKey();
const b = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(2)).publicKey();
function account(id: string, balance: string) {
  return xdr.LedgerEntry.fromXdrObject({
    lastModifiedLedgerSeq: 1,
    ext: { v: 0 },
    data: {
      type: 0,
      account: {
        accountId: { type: 0, ed25519: StrKey.decodeEd25519PublicKey(id) },
        balance: BigInt(balance),
        seqNum: BigInt(1),
        numSubEntries: 0,
        inflationDest: null,
        flags: 0,
        homeDomain: new xdr.XdrString(""),
        thresholds: new Uint8Array(4),
        signers: [],
        ext: { v: 0 },
      },
    },
  });
}
function meta(
  changes: xdr.LedgerEntryChange[],
  before: xdr.LedgerEntryChange[] = [],
) {
  return xdr.TransactionMeta.fromXdrObject({
    v: 3,
    v3: {
      ext: { v: 0 },
      txChangesBefore: before.map((c) => c.toXdrObject()),
      operations: [{ changes: changes.map((c) => c.toXdrObject()) }],
      txChangesAfter: [],
      sorobanMeta: null,
    },
  }).toXdr("base64");
}

test("transaction details reject another record while supporting exact inner/outer fee-bump aliases", () => {
  assert.equal(typeof detail.parseTransactionDetail, "function");
  assert.equal(detail.parseTransactionDetail(tx, tx.hash).hash, tx.hash);
  assert.equal(
    detail.parseTransactionDetail(tx, tx.inner_transaction.hash).hash,
    tx.hash,
  );
  assert.throws(
    () => detail.parseTransactionDetail(tx, "0".repeat(64)),
    /transaction/i,
  );
  assert.throws(() =>
    detail.parseTransactionDetail({ ...tx, fee_charged: "NaN" }, tx.hash),
  );
});

test("meta balances preserve protocol integers and exclude transaction-level fee changes", () => {
  assert.equal(typeof detail.decodeTransactionMetaDetails, "function");
  const raw = meta(
    [
      xdr.LedgerEntryChange.ledgerEntryState(account(a, "90071992547409930")),
      xdr.LedgerEntryChange.ledgerEntryUpdated(account(a, "90071992547409929")),
      xdr.LedgerEntryChange.ledgerEntryState(account(b, "100")),
      xdr.LedgerEntryChange.ledgerEntryUpdated(account(b, "101")),
    ],
    [
      xdr.LedgerEntryChange.ledgerEntryState(account(a, "90071992547410030")),
      xdr.LedgerEntryChange.ledgerEntryUpdated(account(a, "90071992547409930")),
    ],
  );
  assert.deepEqual(detail.decodeTransactionMetaDetails(raw)?.balances, [
    { account: a, asset: "native", delta: "-0.0000001" },
    { account: b, asset: "native", delta: "0.0000001" },
  ]);
});

test("trustline creation and removal retain exact issuer identity in metadata", () => {
  const asset = (issuer: string) =>
    new Asset("USD", issuer).toTrustLineXdrObject().toXdrObject();
  const entry = (issuer: string, balance: bigint) =>
    xdr.LedgerEntry.fromXdrObject({
      lastModifiedLedgerSeq: 1,
      ext: { v: 0 },
      data: {
        type: 1,
        trustLine: {
          accountId: { type: 0, ed25519: StrKey.decodeEd25519PublicKey(a) },
          asset: asset(issuer),
          balance,
          limit: BigInt(1000000),
          flags: 1,
          ext: { v: 0 },
        },
      },
    });
  const key = xdr.LedgerKey.fromXdrObject({
    type: 1,
    trustLine: {
      accountId: { type: 0, ed25519: StrKey.decodeEd25519PublicKey(a) },
      asset: asset(a),
    },
  });
  const raw = meta([
    xdr.LedgerEntryChange.ledgerEntryState(entry(a, BigInt(100))),
    xdr.LedgerEntryChange.ledgerEntryRemoved(key),
    xdr.LedgerEntryChange.ledgerEntryCreated(entry(b, BigInt(5))),
  ]);
  assert.deepEqual(detail.decodeTransactionMetaDetails(raw)?.balances, [
    { account: a, asset: "USD:" + a, delta: "-0.0000100" },
    { account: a, asset: "USD:" + b, delta: "0.0000005" },
  ]);
});

test("unknown balance baselines and undecodable meta stay unavailable", () => {
  const raw = meta([
    xdr.LedgerEntryChange.ledgerEntryUpdated(account(a, "100")),
  ]);
  assert.equal(detail.decodeTransactionMetaDetails(raw)?.balances, null);
  assert.equal(detail.decodeTransactionMetaDetails("invalid"), null);
  assert.deepEqual(detail.decodeTransactionMetaDetails(meta([]))?.balances, []);
});

test("effect balances require complete coverage and retain issuer identity", () => {
  assert.equal(typeof detail.transactionEffectBalances, "function");
  const effects = [
    {
      id: "1",
      type: "account_credited",
      account: a,
      asset_type: "credit_alphanum4",
      asset_code: "USD",
      asset_issuer: a,
      amount: "1.0000001",
    },
    {
      id: "2",
      type: "account_debited",
      account: a,
      asset_type: "credit_alphanum4",
      asset_code: "USD",
      asset_issuer: a,
      amount: "1.0000000",
    },
    {
      id: "3",
      type: "account_credited",
      account: a,
      asset_type: "credit_alphanum4",
      asset_code: "USD",
      asset_issuer: b,
      amount: "2",
    },
  ];
  assert.equal(detail.transactionEffectBalances(effects, false), null);
  assert.deepEqual(detail.transactionEffectBalances(effects, true), [
    { account: a, asset: "USD:" + a, delta: "0.0000001" },
    { account: a, asset: "USD:" + b, delta: "2.0000000" },
  ]);
  assert.equal(detail.transactionEffectBalances([{ ...effects[0], asset: "XLM" }], true), null);
  assert.equal(detail.transactionEffectBalances([{ ...effects[0], asset_type: "native" }], true), null);
  assert.deepEqual(detail.transactionEffectBalances([{ ...effects[0], asset_code: "pool" }], true), [
    { account: a, asset: "pool:" + a, delta: "1.0000001" },
  ]);
});

test("Soroban resource charges and refunds reconcile without confusing limits with actual use", () => {
  const envelope = decodeEnvelopeDetails(tx.envelope_xdr)!;
  const decoded = detail.decodeTransactionMetaDetails(tx.result_meta_xdr)!;
  assert.equal(envelope.resources!.instructions, 1083835);
  assert.deepEqual(decoded.fees, {
    nonRefundable: "6768",
    refundable: "76",
    rent: "56",
  });
  assert.deepEqual(
    detail.transactionResourceFees(
      decoded.fees,
      envelope.resources!.resourceFee,
      tx.fee_charged,
    ),
    {
      resourceCharged: "6844",
      refunded: "108966",
      inclusionCharged: "200",
      nonRefundable: "6768",
      refundable: "76",
      rent: "56",
    },
  );
  assert.equal(
    detail.transactionResourceFees(decoded.fees, "100", tx.fee_charged),
    null,
  );
});

test("decoded XDR renders byte arrays as hex and large integers as exact strings", () => {
  assert.equal(typeof detail.transactionXdrJson, "function");
  const decoded = detail.transactionXdrJson("envelope", tx.envelope_xdr)!;
  assert.ok(decoded.includes("275976400664545632"));
  assert.ok(decoded.includes("0x"));
  assert.equal(decoded.includes('"0":'), false);
  assert.equal(detail.transactionXdrJson("meta", "invalid"), null);
  const feeMeta = detail.transactionXdrJson("fee", tx.fee_meta_xdr)!;
  assert.ok(
    Array.isArray(JSON.parse(feeMeta)),
    "bare fee metadata stays a vector, without the temporary decode wrapper",
  );
});

test("operation identity, ordering, duplicates and incomplete coverage remain explicit", () => {
  assert.equal(typeof detail.parseTransactionOperations, "function");
  const op = {
    id: "2",
    type: "payment",
    source_account: a,
    transaction_hash: tx.hash,
    transaction_successful: true,
  };
  const complete = detail.parseTransactionOperations(
    { _embedded: { records: [op] } },
    tx,
  );
  assert.equal(complete.complete, true);
  assert.equal(
    detail.parseTransactionOperations({ _embedded: { records: [] } }, tx)
      .complete,
    false,
  );
  assert.throws(() =>
    detail.parseTransactionOperations(
      { _embedded: { records: [{ ...op, transaction_hash: "0".repeat(64) }] } },
      tx,
    ),
  );
  assert.throws(() =>
    detail.parseTransactionOperations({ _embedded: { records: [op, op] } }, tx),
  );
});
