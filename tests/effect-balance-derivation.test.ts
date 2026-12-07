import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk/base";
import { transactionEffectBalances, unnettedEffectTypes, unnettedEffectsNote } from "../src/lib/transaction-detail-model";

// The effects fallback nets credits and debits. A result of [] is shown as
// "no balance changed", so it may only come from effects that all either net
// or move no account or trustline balance.

const key = (seed: number) => Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(seed)).publicKey();
const taker = key(1), maker = key(2), issuer = key(3);
const USD = { asset_type: "credit_alphanum4", asset_code: "USD", asset_issuer: issuer };
let serial = 0;
const effect = (type: string, account: string, rest: Record<string, unknown> = {}) => ({ id: String(++serial), type, account, ...rest });
const credit = (account: string, amount: string, asset: Record<string, unknown> = { asset_type: "native" }) => effect("account_credited", account, { amount, ...asset });
const debit = (account: string, amount: string, asset: Record<string, unknown> = { asset_type: "native" }) => effect("account_debited", account, { amount, ...asset });
const trade = (account: string, seller: string) => effect("trade", account, {
  seller, offer_id: "42", sold_amount: "5.0000000", sold_asset_type: "native",
  bought_amount: "1.0000000", bought_asset_type: "credit_alphanum4", bought_asset_code: "USD", bought_asset_issuer: issuer,
});

// The rows' order is the model's own; these cases are about which rows exist.
const byRow = (rows: { account: string; asset: string; delta: string }[] | null) =>
  rows && [...rows].sort((x, y) => (x.account + x.asset).localeCompare(y.account + y.asset));

test("a payment still nets from its credit and debit", () => {
  const effects = [debit(taker, "2.5000000"), credit(maker, "2.5000000")];
  assert.deepEqual(unnettedEffectTypes(effects), []);
  assert.deepEqual(byRow(transactionEffectBalances(effects, true)), byRow([
    { account: taker, asset: "native", delta: "-2.5000000" },
    { account: maker, asset: "native", delta: "2.5000000" },
  ]));
});

test("an offer that crossed has only trade effects, and is never reported as no balance changes", () => {
  const effects = [trade(taker, maker), trade(maker, taker)];
  assert.deepEqual(unnettedEffectTypes(effects), ["trade"]);
  assert.equal(transactionEffectBalances(effects, true), null);
  assert.notDeepEqual(transactionEffectBalances(effects, true), []);
});

test("a path payment's credit and debit do not cover the counterparty's trade, so nothing is derived", () => {
  // Live shape: the sender's debit, the receiver's credit, and a trade effect for each side of every offer taken.
  const effects = [debit(taker, "5.0000000"), credit(taker, "1.0000000", USD), trade(taker, maker), trade(maker, taker)];
  assert.equal(transactionEffectBalances(effects, true), null);
});

test("pool deposits, withdrawals and revocations carry no credit or debit and are not derived", () => {
  for (const type of ["liquidity_pool_deposited", "liquidity_pool_withdrew", "liquidity_pool_revoked"]) {
    const effects = [effect(type, taker, { liquidity_pool: { id: "a".repeat(64) }, shares_received: "1.0000000" })];
    assert.deepEqual(unnettedEffectTypes(effects), [type]);
    assert.equal(transactionEffectBalances(effects, true), null);
  }
});

test("an effect type this view does not know is not assumed to leave balances alone", () => {
  const effects = [credit(taker, "1.0000000"), effect("balance_rebased", taker, { amount: "9.0000000" })];
  assert.deepEqual(unnettedEffectTypes(effects), ["balance_rebased"]);
  assert.equal(transactionEffectBalances(effects, true), null);
});

test("effects whose balance leg arrives as a credit or debit still derive", () => {
  const id = "0".repeat(8) + "b".repeat(64);
  // Live shapes: a claimable balance is created with a debit and claimed with a credit;
  // a merge debits one account and credits the other; a pool swap inside a path payment has both legs.
  const effects = [
    effect("claimable_balance_created", taker, { balance_id: id, amount: "0.0376946", asset: "USD:" + issuer }),
    effect("claimable_balance_claimant_created", maker, { balance_id: id, amount: "0.0376946", asset: "USD:" + issuer }),
    debit(taker, "0.0376946", USD),
    effect("claimable_balance_sponsorship_created", taker, { balance_id: id, sponsor: taker }),
    effect("claimable_balance_claimed", maker, { balance_id: id, amount: "0.0376946", asset: "USD:" + issuer }),
    credit(maker, "0.0376946", USD),
    effect("claimable_balance_sponsorship_removed", taker, { balance_id: id }),
    debit(taker, "1.4989800"),
    credit(maker, "1.4989800"),
    effect("account_removed", taker),
    effect("liquidity_pool_trade", taker, { liquidity_pool: { id: "a".repeat(64) }, sold: { asset: "native", amount: "1.0000000" }, bought: { asset: "USD:" + issuer, amount: "0.2000000" } }),
  ];
  assert.deepEqual(unnettedEffectTypes(effects), []);
  assert.deepEqual(byRow(transactionEffectBalances(effects, true)), byRow([
    { account: taker, asset: "USD:" + issuer, delta: "-0.0376946" },
    { account: maker, asset: "USD:" + issuer, delta: "0.0376946" },
    { account: taker, asset: "native", delta: "-1.4989800" },
    { account: maker, asset: "native", delta: "1.4989800" },
  ]));
});

test("effects that move no balance derive an exact empty list", () => {
  const neutral = [
    "signer_created", "signer_removed", "signer_updated", "data_created", "data_removed", "data_updated", "sequence_bumped",
    "trustline_created", "trustline_removed", "trustline_updated", "trustline_authorized", "trustline_deauthorized",
    "trustline_authorized_to_maintain_liabilities", "trustline_flags_updated", "offer_created", "offer_removed", "offer_updated",
    "account_thresholds_updated", "account_home_domain_updated", "account_flags_updated", "account_inflation_destination_updated",
    "account_sponsorship_created", "account_sponsorship_updated", "account_sponsorship_removed", "trustline_sponsorship_created",
    "data_sponsorship_removed", "signer_sponsorship_updated", "claimable_balance_clawed_back", "liquidity_pool_created", "liquidity_pool_removed",
  ].map(type => effect(type, taker));
  assert.deepEqual(unnettedEffectTypes(neutral), []);
  assert.deepEqual(transactionEffectBalances(neutral, true), []);
  assert.deepEqual(transactionEffectBalances([], true), []);
});

test("incomplete effects are never netted, whatever they hold", () => {
  assert.equal(transactionEffectBalances([credit(taker, "1.0000000")], false), null);
  assert.equal(transactionEffectBalances([], false), null);
});

test("the note names each un-netted effect once and says the net change is not derived", () => {
  const types = unnettedEffectTypes([trade(taker, maker), trade(maker, taker), effect("liquidity_pool_deposited", taker), effect("liquidity_pool_withdrew", taker)]);
  assert.deepEqual(types, ["trade", "liquidity_pool_deposited", "liquidity_pool_withdrew"]);
  assert.equal(
    unnettedEffectsNote(types),
    "Not netted here: trade, pool deposit, pool withdrawal. These effects carry no credit or debit, so the net change per account is not derived. Open Raw effects to read them.",
  );
});
