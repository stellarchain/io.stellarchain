import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DUST_STROOPS, operationOrigin, spamCounts, spamReason, spamReasons, spamTransactions, transactionOrigin, type SpamContext } from "../src/lib/spam";
import { parseUnsignedStellarAmount } from "../src/lib/stellar-amount";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";

// Requirements:
// 1. What the account does itself is never spam.
// 2. Dust: XLM under 0.01 sent by someone else, compared exactly in stroops.
// 3. Unsolicited airdrop: a claimable balance another account created in an asset the Directory does not verify;
//    the rule waits while the Directory is not loaded, and an XLM claimable balance is judged as dust.
// 4. Flagged sender: the Directory labels the sender as a warning; it outranks the other rules.
// 5. Origin: an operation is the account's when it is the source; a transaction when it is the source or paid the fee.
// 6. A transaction from someone else is spam only when all its loaded actions are; unknown transactions are never judged.
// 7. On a network-wide list (no account), the same rules apply to every operation.

const ME = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const OTHER = "GCEQUY45AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const SCAMMER = "GSCAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const USDC = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const context: SpamContext = { account: ME, verifiedAsset: (asset) => asset === USDC, flagged: (address) => address === SCAMMER };
let next = 0;
const op = (fields: Partial<EvidenceOperation>): EvidenceOperation => ({ id: String(++next), type: "payment", source_account: OTHER, transaction_hash: "t" + next, ...fields });
const pay = (amount: string, fields: Partial<EvidenceOperation> = {}) => op({ type: "payment", from: fields.source_account ?? OTHER, to: ME, asset_type: "native", amount, ...fields });
const airdrop = (asset: string, amount = "1.0000000", fields: Partial<EvidenceOperation> = {}) => op({ type: "create_claimable_balance", asset, amount, claimants: [{ destination: ME }], ...fields });

test("the account's own actions are never spam, however small or whoever it pays", () => {
  assert.equal(spamReason(pay("0.0000001", { source_account: ME, from: ME, to: OTHER }), context), null);
  assert.equal(spamReason(airdrop("FAKE:GFAKE", "0.0091000", { source_account: ME }), context), null);
  assert.equal(spamReason(op({ type: "set_options", source_account: ME }), context), null);
});

test("XLM under 0.01 from someone else is dust; 0.01 and up is not", () => {
  assert.equal(spamReason(pay("0.0000001"), context), "dust");
  assert.equal(spamReason(pay("0.0099999"), context), "dust");
  assert.equal(spamReason(pay("0.0100000"), context), null);
  assert.equal(spamReason(pay("640.2885374"), context), null);
  assert.equal(spamReason(op({ type: "path_payment_strict_send", to: ME, asset_type: "native", amount: "0.0010000" }), context), "dust");
  // Not native, not to this account, or not a plain amount: not dust.
  assert.equal(spamReason(pay("0.0000001", { asset_type: "credit_alphanum4", asset_code: "USDC" }), context), null);
  assert.equal(spamReason(pay("0.0000001", { to: OTHER }), context), null);
  assert.equal(spamReason(pay("tiny"), context), null);
});

test("path dust requires a supported destination received in native XLM", () => {
  const path = pay("0.0010000", { type: "path_payment_strict_send", destination_min: "0.0010000", transaction_successful: true });
  assert.equal(spamReason(path, context), "dust");
  assert.equal(spamReason({ ...path, transaction_successful: undefined }, context), "dust");
  assert.equal(spamReason({ ...path, destination_min: "0.0010001" }, context), null);
  assert.equal(spamReason({ ...path, destination_min: "0.0010001", transaction_successful: undefined }, context), null);
  assert.equal(spamReason({ ...path, transaction_successful: false, amount: "0.0000000" }, context), null);
  assert.equal(spamReason({ ...path, transaction_successful: false }, context), null);
  assert.equal(spamReason({ ...path, asset: USDC }, context), null);
});

test("a claimable balance from someone else in an unverified asset is an airdrop; a verified one is not", () => {
  assert.equal(spamReason(airdrop("NEWUSDC:GARQNPEMUHXY7E7Z5JCEOAIWV2BSSOHAPE2OYHI4A32CPFFW6ZNOUUSD"), context), "airdrop");
  assert.equal(spamReason(airdrop(USDC, "250.0000000"), context), null);
  // While the Directory is not loaded nothing is called an airdrop, so nothing real is hidden and then shown.
  assert.equal(spamReason(airdrop("NEWUSDC:GARQNPEMUHXY7E7Z5JCEOAIWV2BSSOHAPE2OYHI4A32CPFFW6ZNOUUSD"), { ...context, verifiedAsset: undefined }), null);
  // XLM claimable balances are judged by amount.
  assert.equal(spamReason(airdrop("native", "0.0010000"), context), "dust");
  assert.equal(spamReason(airdrop("native", "5.0000000"), context), null);
});

test("a sender the Directory flags is spam whatever it sends, ahead of every other rule", () => {
  assert.equal(spamReason(pay("100.0000000", { source_account: SCAMMER, from: SCAMMER }), context), "flagged");
  assert.equal(spamReason(pay("0.0000001", { source_account: SCAMMER, from: SCAMMER }), context), "flagged");
  assert.equal(spamReason(op({ type: "create_account", source_account: SCAMMER, funder: SCAMMER, account: ME, starting_balance: "1.0000000" }), context), "flagged");
  assert.equal(spamReason(op({ type: "create_account", source_account: OTHER, funder: OTHER, account: ME, starting_balance: "1.0000000" }), context), null);
});

test("origin: the account made an operation when it is its source, a transaction when it is its source or fee payer", () => {
  assert.equal(operationOrigin({ source_account: ME }, ME), "self");
  assert.equal(operationOrigin({ source_account: OTHER }, ME), "others");
  assert.equal(transactionOrigin({ source_account: ME }, ME), "self");
  assert.equal(transactionOrigin({ source_account: OTHER, fee_account: ME }, ME), "self");
  assert.equal(transactionOrigin({ source_account: OTHER, fee_account: OTHER }, ME), "others");
});

test("a transaction is spam only when all its loaded actions are, under the strongest of their rules", () => {
  const ops = [
    pay("0.0000001", { transaction_hash: "allDust" }),
    pay("0.0000001", { transaction_hash: "allDust" }),
    pay("0.0000001", { transaction_hash: "mixed" }),
    pay("90.0000000", { transaction_hash: "mixed" }),
    pay("0.0000001", { transaction_hash: "worst" }),
    pay("0.0000001", { transaction_hash: "worst", source_account: SCAMMER, from: SCAMMER }),
    pay("0.0000001", { transaction_hash: "mine", source_account: ME, from: ME, to: OTHER }),
  ];
  const verdicts = spamTransactions(ops, context);
  assert.equal(verdicts.get("allDust"), "dust");
  assert.equal(verdicts.get("mixed"), null);
  assert.equal(verdicts.get("worst"), "flagged");
  assert.equal(verdicts.get("mine"), null);
  assert.equal(verdicts.has("neverLoaded"), false);
});

test("on a network-wide list the rules apply to every operation", () => {
  const network: SpamContext = { verifiedAsset: context.verifiedAsset, flagged: context.flagged };
  assert.equal(spamReason(pay("0.0000001", { to: OTHER }), network), "dust");
  assert.equal(spamReason(airdrop("FAKE:GFAKE"), network), "airdrop");
  assert.equal(spamReason(pay("12.0000000", { to: OTHER }), network), null);
});

test("this account's latest 200 operations: 4 are its own, and the rest is dust, airdrops and a handful of real deposits", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/account-spam-operations.json", import.meta.url), "utf8")) as { account: string; operations: EvidenceOperation[] };
  assert.equal(fixture.account, ME);
  const ops = fixture.operations;
  assert.equal(ops.length, 200);
  assert.equal(ops.filter((row) => operationOrigin(row, ME) === "self").length, 4);
  // Every asset airdropped here is unverified; the one XLM claimable balance (10 XLM) is judged by amount and kept.
  const reasons = spamReasons(ops, { account: ME, verifiedAsset: () => false, flagged: () => false });
  const { counts, total } = spamCounts(reasons.values());
  assert.deepEqual(counts, { flagged: 0, dust: 151, airdrop: 37 });
  assert.equal(total, 188);
  // What is left: the account's 4 actions and 8 of others that pass every rule (deposits, an account creation, a contract call).
  const kept = ops.filter((row) => !reasons.has(row.id));
  assert.equal(kept.length, 12);
  assert.ok(kept.some((row) => row.amount === "42049.2719926"), "a real deposit is kept");
  assert.ok(kept.every((row) => row.source_account === ME || parseUnsignedStellarAmount(row.amount ?? row.starting_balance) === null || parseUnsignedStellarAmount(row.amount ?? row.starting_balance)! >= DUST_STROOPS));
});
