import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyTransactionMetaWitness, transactionMetaWitnessPath } from "../src/lib/transaction-meta-witness";

const frozen = JSON.parse(readFileSync(new URL("./fixtures/transaction-work-fee-bump.json", import.meta.url), "utf8"));
const tx = { ...frozen, result_meta_xdr: undefined };
const witness = {
  status: "SUCCESS", txHash: tx.hash, ledger: tx.ledger, createdAt: String(Date.parse(tx.created_at) / 1000),
  applicationOrder: Number((BigInt(tx.paging_token) % (BigInt(1) << BigInt(32))) >> BigInt(12)),
  envelopeXdr: tx.envelope_xdr, resultXdr: tx.result_xdr, resultMetaXdr: frozen.result_meta_xdr,
};

test("metadata from a retained read attaches only to the exact confirmed record", () => {
  assert.equal(transactionMetaWitnessPath(tx.hash), `/api/transaction-meta/${tx.hash}`);
  assert.throws(() => transactionMetaWitnessPath("/foreign"));
  assert.deepEqual(applyTransactionMetaWitness(tx, witness), frozen);
});

test("record, scope, transaction ordering and exact XDR conflicts leave metadata unattached", () => {
  for (const change of [
    { txHash: "a".repeat(64) }, { ledger: tx.ledger + 1 }, { applicationOrder: witness.applicationOrder + 1 },
    { createdAt: "1" }, { status: "FAILED" }, { envelopeXdr: "AAAA" }, { resultXdr: "AAAA" },
    { resultMetaXdr: null }, { resultMetaXdr: "invalid" },
  ]) assert.equal(applyTransactionMetaWitness(tx, { ...witness, ...change }), null);
  assert.equal(applyTransactionMetaWitness({ ...tx, envelope_xdr: undefined }, witness), null);
});
