import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Asset, Keypair, StrKey, xdr } from "@stellar/stellar-sdk/base";
import * as detail from "../src/lib/transaction-detail-model";
import { parseTransactionDetail } from "../src/lib/transaction-detail-read";
import { decodeEnvelopeDetails } from "../src/lib/envelope-details";
import { decodeTransactionOutcome } from "../src/lib/transaction-evidence";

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
  assert.equal(parseTransactionDetail(tx, tx.hash).hash, tx.hash);
  assert.equal(
    parseTransactionDetail(tx, tx.inner_transaction.hash).hash,
    tx.hash,
  );
  const feeBump = "c".repeat(64);
  assert.equal(parseTransactionDetail({
    ...tx,
    fee_bump_transaction: { ...tx.fee_bump_transaction, hash: feeBump },
  }, feeBump.toUpperCase()).hash, tx.hash);
  assert.throws(() =>
    parseTransactionDetail({ ...tx, hash: null }, tx.inner_transaction.hash),
  );
  assert.throws(
    () => parseTransactionDetail(tx, "0".repeat(64)),
    /transaction/i,
  );
  assert.throws(() =>
    parseTransactionDetail({ ...tx, fee_charged: "NaN" }, tx.hash),
  );
});

test("transaction details require a ledger that agrees with a recognized application token", () => {
  const padded = { ...tx, paging_token: `00${tx.paging_token}` };
  assert.equal(parseTransactionDetail(padded, tx.hash), padded);
  assert.throws(() => parseTransactionDetail({ ...padded, ledger: tx.ledger + 1 }, tx.hash), /valid record/);
});

test("transaction details keep the protocol ledger range with missing or opaque application tokens", () => {
  for (const paging_token of [undefined, "legacy-cursor", "99", Number(tx.paging_token)]) {
    for (const ledger of [1, 0xffffffff]) {
      const legacy = { ...tx, ledger, paging_token };
      assert.equal(parseTransactionDetail(legacy, tx.hash), legacy);
    }
    for (const ledger of [0, 1.5, "123", 0x100000000]) {
      assert.throws(() => parseTransactionDetail({ ...tx, ledger, paging_token }, tx.hash), /valid record/);
    }
  }
});

test("transaction detail rejects a decoded result which contradicts the reported outcome", () => {
  assert.equal(decodeTransactionOutcome(tx.result_xdr).code, "txFeeBumpInnerSuccess");
  assert.throws(() => parseTransactionDetail({ ...tx, successful: false }, tx.hash), /valid record for this transaction/);

  const failure = xdr.TransactionResult.fromXdrObject({
    feeCharged: BigInt(100), result: { code: -1, results: [{ code: -1 }] }, ext: { v: 0 },
  }).toXdr("base64");
  const classic = { ...tx, fee_bump_transaction: undefined, inner_transaction: undefined, envelope_xdr: undefined, result_xdr: failure };
  assert.equal(decodeTransactionOutcome(failure).code, "txFailed");
  assert.throws(() => parseTransactionDetail({ ...classic, successful: true }, tx.hash), /valid record for this transaction/);
  assert.equal(parseTransactionDetail({ ...classic, successful: false }, tx.hash).successful, false);
});

test("fee-bump outcomes require the outer code and decoded inner result to agree", () => {
  const wire = xdr.TransactionResult.fromXdr(tx.result_xdr, "base64").toXdrObject();
  assert.equal(wire.result.code, 1);
  const pair = wire.result.innerResultPair;
  const innerFailure = xdr.TransactionResult.fromXdrObject({
    ...wire,
    result: { code: 1, innerResultPair: {
      ...pair, result: { ...pair.result, result: { code: -1, results: [{ code: -1 }] } },
    } },
  }).toXdr("base64");
  const innerSuccess = xdr.TransactionResult.fromXdrObject({
    ...wire, result: { code: -13, innerResultPair: pair },
  }).toXdr("base64");

  for (const [result_xdr, successful] of [[innerFailure, true], [innerSuccess, false]] as const) {
    assert.throws(() => parseTransactionDetail({ ...tx, result_xdr, successful }, tx.hash), /valid record for this transaction/);
    assert.deepEqual(decodeTransactionOutcome(result_xdr), { code: null, operations: [] });
  }

  const earlyFailure = xdr.TransactionResult.fromXdrObject({
    ...wire,
    result: { code: -13, innerResultPair: {
      ...pair, result: { ...pair.result, result: { code: -5 } },
    } },
  }).toXdr("base64");
  assert.equal(parseTransactionDetail({ ...tx, result_xdr: earlyFailure, successful: false }, tx.hash).successful, false);
  assert.deepEqual(decodeTransactionOutcome(earlyFailure), {
    code: "txFeeBumpInnerFailed", operations: [], failure: { code: "txBadSeq", operations: [] },
  });
});

test("fee-bump result XDR verifies the reported inner hash when both are available", () => {
  const foreign = "f".repeat(64);
  const bad = { ...tx, inner_transaction: { ...tx.inner_transaction, hash: foreign } };
  assert.throws(() => parseTransactionDetail(bad, foreign), /valid record for this transaction/);
  assert.throws(() => parseTransactionDetail(bad, tx.hash), /valid record for this transaction/);
  const upper = tx.inner_transaction.hash.toUpperCase();
  assert.equal(parseTransactionDetail({ ...tx, inner_transaction: { ...tx.inner_transaction, hash: upper } }, upper).hash, tx.hash);
  const unproved = { ...bad, result_xdr: "invalid" };
  assert.equal(parseTransactionDetail(unproved, foreign), unproved);
});

test("unavailable optional result XDR preserves the raw transaction and its stated outcome", () => {
  for (const result_xdr of [undefined, null, "", "invalid"]) {
    const reported = { ...tx, successful: false, result_xdr };
    assert.equal(parseTransactionDetail(reported, tx.hash), reported);
  }
});

test("standalone operation context keeps only evidence that agrees with the parent", () => {
  const ledger = 65361580;
  const parentToken = (BigInt(ledger) << BigInt(32)) + (BigInt(3) << BigInt(12));
  const hash = "b".repeat(64);
  const op = {
    id: (parentToken + BigInt(2)).toString(), type: "payment",
    source_account: a, transaction_hash: hash, transaction_successful: true,
  };
  const parent = parseTransactionDetail({
    hash, paging_token: parentToken.toString(), ledger, successful: true,
    operation_count: 2, source_account: a, created_at: "2026-11-07T23:25:42Z", fee_charged: "100",
  }, hash);

  assert.deepEqual(detail.operationParentContext(op, parent), {
    parent, position: 2, outcome: true, conflict: null,
  });
  const dissentingOutcome = { ...parent, successful: false };
  assert.deepEqual(detail.operationParentContext(op, dissentingOutcome), {
    parent: dissentingOutcome, position: 2, outcome: undefined, conflict: "outcome",
  });
  for (const record of [
    { ...parent, paging_token: (parentToken + BigInt(4096)).toString() },
    { ...parent, ledger: ledger + 1 },
    { ...parent, operation_count: 1 },
  ]) {
    assert.deepEqual(detail.operationParentContext(op, record), {
      parent: undefined, position: null, outcome: undefined, conflict: "parent",
    });
  }

  for (const legacy of [{ ...parent, paging_token: undefined }, { ...parent, paging_token: "99" }]) {
    assert.deepEqual(detail.operationParentContext(op, legacy as typeof parent), {
      parent: legacy, position: null, outcome: true, conflict: null,
    });
  }
  assert.deepEqual(detail.operationParentContext(op), {
    parent: undefined, position: null, outcome: true, conflict: null,
  });
  assert.equal(detail.operationParentContext({ ...op, transaction_successful: undefined }, parent).outcome, undefined);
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
  assert.throws(() =>
    detail.parseTransactionOperations(
      { _embedded: { records: [op, { ...op, id: "02" }] } },
      { ...tx, operation_count: 2 },
    ),
    /inconsistent transaction operations/,
  );
});

test("transaction operation results follow witnessed positions in partial pages", () => {
  const transaction = { ...tx, operation_count: 2 };
  const parent = BigInt(transaction.paging_token);
  const op = {
    id: (parent + BigInt(2)).toString(),
    type: "payment", source_account: a, transaction_hash: tx.hash, transaction_successful: true,
  };
  const results = [{ action: "Operation", code: "opBadAuth" }, { action: "Operation", code: "opNoAccount" }];
  const rows = (records: typeof op[], outcomes = results) => detail.transactionOperationRows(
    detail.parseTransactionOperations({ _embedded: { records } }, transaction),
    transaction,
    outcomes,
  );
  assert.deepEqual(rows([op]), [{ op, position: 2, result: "opNoAccount" }]);
  for (const unaligned of [[], results.slice(0, 1)]) {
    assert.deepEqual(rows([op], unaligned), [{ op, position: 2, result: undefined }]);
  }

  const wrongParent = { ...op, id: (parent + BigInt(4097)).toString() };
  assert.throws(() => rows([wrongParent, op]), /inconsistent transaction operations/);
  const wrongLedger = { ...op, id: (BigInt(op.id) + BigInt(4294967296)).toString() };
  assert.throws(() => detail.parseTransactionOperations(
    { _embedded: { records: [wrongLedger] } },
    { ...transaction, paging_token: "opaque" },
  ), /inconsistent transaction operations/);

  const zeroPosition = { ...op, id: parent.toString() };
  const outOfRange = { ...op, id: (parent + BigInt(3)).toString() };
  assert.deepEqual(rows([zeroPosition]), [
    { op: zeroPosition, position: undefined, result: undefined },
  ]);
  assert.throws(() => rows([outOfRange]), /inconsistent transaction operations/);

  const legacyFirst = { ...op, id: "1" }, legacySecond = { ...op, id: "2" };
  assert.deepEqual(rows([legacySecond]), [{ op: legacySecond, position: undefined, result: undefined }]);
  assert.deepEqual(rows([legacySecond, legacyFirst]), [
    { op: legacyFirst, position: undefined, result: undefined },
    { op: legacySecond, position: undefined, result: undefined },
  ]);
});

test("a witnessed operation beyond the parent count cannot complete the transaction page", () => {
  const transaction = { ...tx, operation_count: 1 };
  const operation = {
    id: (BigInt(tx.paging_token) + BigInt(2)).toString(),
    type: "payment", source_account: a, transaction_hash: tx.hash, transaction_successful: true,
  };
  const raw = { _embedded: { records: [operation] } };
  assert.throws(() => detail.parseTransactionOperations(raw, transaction), /inconsistent transaction operations/);

  const opaque = { ...transaction, paging_token: "legacy" };
  const page = detail.parseTransactionOperations(raw, opaque);
  assert.deepEqual(detail.transactionOperationRows(page, opaque, [{ action: "Operation", code: "opBadAuth" }]), [
    { op: operation, position: undefined, result: undefined },
  ]);
});

test("transaction operation codes require compatible concrete actions", () => {
  const op = {
    id: (BigInt(tx.paging_token) + BigInt(1)).toString(),
    type: "payment", source_account: a, transaction_hash: tx.hash, transaction_successful: true,
  };
  const row = (type: string, outcome: { action: string; code: string }) => {
    const record = { ...op, type };
    const page = detail.parseTransactionOperations({ _embedded: { records: [record] } }, tx);
    return detail.transactionOperationRows(page, tx, [outcome])[0];
  };
  const xdrResult = xdr.TransactionResult.fromXdrObject({
    feeCharged: BigInt(100),
    result: { code: -1, results: [{ code: 0, tr: { type: 3, manageSellOfferResult: { code: -1 } } }] },
    ext: { v: 0 },
  }).toXdr("base64");
  const [offerOutcome] = decodeTransactionOutcome(xdrResult).operations;
  assert.equal(offerOutcome.action, "manageSellOffer");
  assert.deepEqual(row("payment", offerOutcome), { op, position: 1, result: undefined });
  assert.equal(row("manage_offer", offerOutcome).result, offerOutcome.code);
  for (const [type, action] of [
    ["payment", "payment"],
    ["payment", "Operation"],
    ["manage_offer", "manageSellOffer"],
    ["create_passive_offer", "createPassiveSellOffer"],
    ["path_payment", "pathPaymentStrictReceive"],
    ["bump_footprint_expiration", "extendFootprintTtl"],
    ["set_trust_line_flags", "setTrustLineFlags"],
  ]) {
    assert.equal(row(type, { action, code: "sourceCode" }).result, "sourceCode", type);
  }
});

test("transaction operation position uses the exact decimal parent token", () => {
  const op = {
    id: (BigInt(tx.paging_token) + BigInt(1)).toString(),
    type: "payment", source_account: a, transaction_hash: tx.hash, transaction_successful: true,
  };
  const page = detail.parseTransactionOperations({ _embedded: { records: [op] } }, tx);
  const results = [{ action: "Operation", code: "opBadAuth" }];
  const ledgerPrefix = BigInt(tx.ledger) << BigInt(32);
  const zeroOrderOperation = { ...op, id: (ledgerPrefix + BigInt(1)).toString() };
  const zeroOrderPage = detail.parseTransactionOperations({ _embedded: { records: [zeroOrderOperation] } }, tx);
  assert.deepEqual(
    detail.transactionOperationRows(zeroOrderPage, { ...tx, paging_token: ledgerPrefix.toString() }, results),
    [{ op: zeroOrderOperation, position: undefined, result: undefined }],
  );
  assert.deepEqual(
    detail.transactionOperationRows(page, { ...tx, paging_token: "0" + tx.paging_token }, results),
    [{ op, position: 1, result: "opBadAuth" }],
  );
  assert.deepEqual(
    detail.transactionOperationRows(page, { ...tx, paging_token: "9".repeat(20) }, results),
    [{ op, position: undefined, result: undefined }],
  );
});
