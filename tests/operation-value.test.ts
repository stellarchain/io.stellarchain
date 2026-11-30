import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { operationValuation } from "../src/lib/operation-value";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";

const sender = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const native = { asset_type: "native" };
const issued = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer };
const payment: EvidenceOperation = {
  id: "1", type: "payment", source_account: sender, from: sender, to: recipient,
  transaction_hash: "a".repeat(64), transaction_successful: true,
  amount: "900719925474.0993001", ...native,
};
const path = {
  ...payment, ...issued, type: "path_payment_strict_receive", amount: "10.0000000",
  source_amount: "20.0000001", source_asset_type: "native",
  source_max: "999.0000000", destination_min: "999.0000001",
};
const amounts = (operation: EvidenceOperation, account?: string) =>
  operationValuation(operation, account).map(({ amount, asset }) => [amount, asset]);

test("classic payments retain exact amounts, issuer identity, and a single self-payment", () => {
  assert.deepEqual(amounts(payment, sender), [["900719925474.0993001", "XLM"]]);
  assert.deepEqual(amounts({ ...payment, ...issued }), [["900719925474.0993001", `USDC:${issuer}`]]);
  assert.deepEqual(amounts({ ...payment, to: sender }, sender), [["900719925474.0993001", "XLM"]]);
  assert.deepEqual(amounts({ ...payment, ...issued, asset: "native" }, sender), []);
});

test("path payments select executed legs by the underlying account, including muxed roles", () => {
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(sender), Buffer.alloc(8, 1)]));
  assert.deepEqual(amounts({ ...path, from_muxed: muxed }, muxed), [["20.0000001", "XLM"]]);
  assert.deepEqual(amounts(path, recipient), [["10.0000000", `USDC:${issuer}`]]);
  assert.deepEqual(amounts(path), [["20.0000001", "XLM"], ["10.0000000", `USDC:${issuer}`]]);
  assert.deepEqual(amounts({ ...path, to: sender }, sender), amounts(path));
  assert.deepEqual(amounts({ ...path, source_amount: undefined, send_amount: undefined }, sender), []);
  assert.deepEqual(amounts({ ...path, source_amount: undefined, send_amount: "2.0000000" }, sender), [["2.0000000", "XLM"]]);
  assert.deepEqual(amounts({ ...path, send_amount: "5.0000000" }, sender), []);
  assert.deepEqual(amounts({ ...path, from: recipient }, sender), []);
  assert.deepEqual(operationValuation({ ...path, sponsor: issuer }, issuer), [
    { label: "Reported path payment source", amount: "20.0000001", asset: "XLM" },
    { label: "Reported path payment destination", amount: "10.0000000", asset: `USDC:${issuer}` },
  ]);
});

test("failed classic amounts remain explicitly attempted and unknown outcomes are withheld", () => {
  const failed = { ...path, transaction_successful: false };
  assert.deepEqual(operationValuation(failed, sender), [
    { label: "Attempted send · not transferred", amount: "20.0000001", asset: "XLM" },
  ]);
  assert.deepEqual(operationValuation({ ...payment, transaction_successful: false }, recipient), [
    { label: "Attempted payment · not transferred", amount: payment.amount, asset: "XLM" },
  ]);
  assert.deepEqual(amounts({ ...path, transaction_successful: undefined }, recipient), []);
});

test("failed path payments omit result-side zero placeholders and retain reported attempts", () => {
  const receive = { ...path, transaction_successful: false, source_amount: "0.0000000" };
  const send = { ...path, transaction_successful: false, type: "path_payment_strict_send", amount: "0.0000000" };
  assert.deepEqual(amounts(receive), [["10.0000000", `USDC:${issuer}`]]);
  assert.deepEqual(amounts(receive, sender), []);
  assert.deepEqual(amounts(send), [["20.0000001", "XLM"]]);
  assert.deepEqual(amounts(send, recipient), []);
  assert.deepEqual(amounts({ ...receive, source_amount: "20.0000001" }, sender), [["20.0000001", "XLM"]]);
  assert.deepEqual(amounts({ ...send, amount: "10.0000000" }, recipient), [["10.0000000", `USDC:${issuer}`]]);
});

test("only the successful path leg contradicted by its explicit bound is withheld", () => {
  const excessiveSource = { ...path, source_max: "20.0000000" };
  const insufficientDestination = { ...path, type: "path_payment_strict_send", destination_min: "10.0000001" };

  assert.deepEqual(amounts(excessiveSource), [["10.0000000", `USDC:${issuer}`]]);
  assert.deepEqual(amounts(excessiveSource, sender), []);
  assert.deepEqual(amounts(insufficientDestination), [["20.0000001", "XLM"]]);
  assert.deepEqual(amounts(insufficientDestination, recipient), []);

  assert.deepEqual(amounts({ ...excessiveSource, source_max: "20.0000001" }, sender), [["20.0000001", "XLM"]]);
  assert.deepEqual(amounts({ ...insufficientDestination, destination_min: "10" }, recipient), [["10.0000000", `USDC:${issuer}`]]);
  assert.deepEqual(amounts({ ...excessiveSource, transaction_successful: false }, sender), [["20.0000001", "XLM"]]);
  assert.deepEqual(amounts({ ...insufficientDestination, transaction_successful: false }, recipient), [["10.0000000", `USDC:${issuer}`]]);
});

test("funding uses exact starting balance; other operation fields are not proof of movements", () => {
  const create: EvidenceOperation = {
    ...payment, type: "create_account", account: recipient, starting_balance: "2.0000001",
  };
  assert.deepEqual(amounts(create, recipient), [["2.0000001", "XLM"]]);
  assert.match(operationValuation({ ...create, transaction_successful: false })[0].label, /Attempted.*not transferred/);
  for (const type of ["account_merge", "manage_sell_offer", "change_trust", "claim_claimable_balance", "clawback_claimable_balance", "liquidity_pool_deposit", "manage_data"]) {
    assert.deepEqual(amounts({ ...payment, type }, sender), [], type);
  }
});

test("claimable balance creation values the stated asset and exact amount", () => {
  const creation: EvidenceOperation = {
    id: "2", type: "create_claimable_balance", source_account: sender,
    transaction_hash: payment.transaction_hash, transaction_successful: true,
    asset: "native", amount: "2.0000001",
  };
  assert.deepEqual(operationValuation(creation, sender), [
    { label: "Claimable balance created", amount: "2.0000001", asset: "native" },
  ]);
  assert.deepEqual(amounts({ ...creation, asset: `USDC:${issuer}`, amount: "900719925474.0993001" }), [
    ["900719925474.0993001", `USDC:${issuer}`],
  ]);
  assert.deepEqual(operationValuation({ ...creation, transaction_successful: false }), [
    { label: "Attempted claimable balance creation", amount: "2.0000001", asset: "native" },
  ]);
  assert.deepEqual(amounts({ ...creation, transaction_successful: undefined }), []);
  assert.deepEqual(amounts({ ...creation, asset: "USDC" }), []);
  assert.deepEqual(amounts({ ...creation, amount: "922337203685.4775808" }), []);
  assert.deepEqual(amounts({ ...creation, type: "claim_claimable_balance" }), []);
  assert.deepEqual(amounts({ ...creation, type: "clawback_claimable_balance" }), []);
});

test("classic clawback values the exact issuer asset and validates reported parties", () => {
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(sender), Buffer.alloc(8, 1)]));
  const clawback = {
    id: "3", type: "clawback", source_account: issuer, from: sender, from_muxed: muxed,
    transaction_hash: payment.transaction_hash, transaction_successful: true,
    ...issued, amount: "3.2100001",
  };
  assert.deepEqual(operationValuation(clawback, muxed), [
    { label: "Clawed back", amount: "3.2100001", asset: `USDC:${issuer}` },
  ]);
  assert.equal(operationValuation(clawback, issuer)[0].label, "Issuer clawback");
  assert.equal(operationValuation(clawback, recipient)[0].label, "Reported clawback");
  assert.equal(operationValuation({ ...clawback, transaction_successful: false }, sender)[0].label, "Attempted clawback · not transferred");
  for (const invalid of [
    { source_account: recipient }, { from: recipient }, { asset_type: "native" },
    { asset_issuer: recipient }, { asset_type: "unrecognized" }, { amount: "0.0000000" },
    { amount: "922337203685.4775808" }, { transaction_successful: undefined },
  ]) assert.deepEqual(operationValuation({ ...clawback, ...invalid }, sender), []);
});

const pool = {
  id: "4", source_account: sender, transaction_hash: payment.transaction_hash,
  transaction_successful: true, liquidity_pool_id: "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088",
};
const reserves = [{ asset: "native", amount: "1.0000001" }, { asset: `USDC:${issuer}`, amount: "2.0000001" }];
const deposit = { ...pool, type: "liquidity_pool_deposit", reserves_deposited: reserves,
  reserves_max: [{ asset: "native", amount: "15.0000000" }, { asset: `USDC:${issuer}`, amount: "25.0000000" }], shares_received: "0.5000000" };
const withdraw = { ...pool, type: "liquidity_pool_withdraw", shares: "0.5000000",
  reserves_received: [{ ...reserves[0], amount: "0.0000000" }, reserves[1]] };

test("successful pool operations value both actual reserves and preserve zero withdrawal legs", () => {
  assert.deepEqual(operationValuation(deposit, sender), reserves.map(reserve => ({ label: "Reserve deposited", ...reserve })));
  assert.deepEqual(operationValuation(withdraw, sender), withdraw.reserves_received.map(reserve => ({ label: "Reserve withdrawn", ...reserve })));
  const reversed = [reserves[1], reserves[0]];
  assert.deepEqual(amounts({ ...deposit, reserves_max: undefined }), amounts(deposit));
  assert.deepEqual(amounts({ ...deposit, reserves_max: reversed }), amounts(deposit));
  assert.deepEqual(amounts({ ...deposit, reserves_deposited: reversed }), amounts(deposit).reverse());
  assert.deepEqual(amounts({ ...withdraw, reserves_min: [...withdraw.reserves_received].reverse() }), amounts(withdraw));
  for (const invalid of [
    { transaction_successful: false }, { transaction_successful: undefined }, { liquidity_pool_id: "foreign" },
    { reserves_deposited: [] }, { reserves_deposited: [reserves[0], reserves[0]] },
    { reserves_deposited: [reserves[0], { asset: "USDC", amount: "2.0000001" }] },
    { reserves_deposited: [reserves[0], { ...reserves[1], amount: "922337203685.4775808" }] },
  ]) assert.deepEqual(operationValuation({ ...deposit, ...invalid }, sender), []);
});

test("pool reserves belong to the exact reported pool ID", () => {
  const otherPool = "353065db28f54194c26b7670551cd742fb9d2c403788ab51ac1be995ae518b58";
  assert.deepEqual(amounts({ ...deposit, liquidity_pool_id: otherPool }), []);
  for (const foreign of [`USDC:${recipient}`, `USD:${issuer}`]) {
    const mismatched = [reserves[0], { ...reserves[1], asset: foreign }];
    assert.deepEqual(amounts({ ...deposit, reserves_deposited: mismatched, reserves_max: mismatched }), []);
    assert.deepEqual(amounts({ ...withdraw, reserves_received: mismatched, reserves_min: mismatched }), []);
  }
});

test("successful pool deposits require a positive result for both reserves", () => {
  for (const zero of [0, 1]) {
    const results = reserves.map((reserve, index) => index === zero
      ? { ...reserve, amount: "0.0000000" }
      : reserve);
    assert.deepEqual(amounts({ ...deposit, reserves_deposited: results }), []);
  }
});

test("pool deposits cannot exceed a reported maximum by asset", () => {
  const exceeded = [{ ...reserves[0], amount: "1.0000000" }, reserves[1]];
  assert.deepEqual(amounts({ ...deposit, reserves_max: exceeded }), []);
  assert.deepEqual(amounts({ ...deposit, reserves_max: [...exceeded].reverse() }), []);
  for (const malformed of [
    null, [reserves[0]], [reserves[0], reserves[0]],
    [reserves[0], { ...reserves[1], asset: `USDC:${recipient}` }],
    [reserves[0], { ...reserves[1], amount: "922337203685.4775808" }],
  ]) assert.deepEqual(amounts({ ...deposit, reserves_max: malformed }), []);
});

test("pool withdrawals cannot fall below a reported minimum by asset", () => {
  const missed = [{ ...reserves[0], amount: "0.0000001" }, reserves[1]];
  assert.deepEqual(amounts({ ...withdraw, reserves_min: missed }), []);
  assert.deepEqual(amounts({ ...withdraw, reserves_min: [...missed].reverse() }), []);
});

test("Soroban valuation lists each explicit successful transfer once without inferring arguments", () => {
  const transfer = { type: "transfer", from: contract, to: recipient, amount: "0.000000123", ...native };
  const invoke: EvidenceOperation = {
    ...payment, type: "invoke_host_function",
    asset_balance_changes: [
      transfer,
      { ...transfer, amount: "2.0000001", ...issued },
      { ...transfer, amount: "9.0000000", type: "mint" },
      { ...transfer, amount: "99.0000000", to: undefined },
      { ...transfer, amount: "999.0000000", asset_code: "BTC" },
      { ...transfer, amount: "7.0000000", to: sender },
      transfer,
    ],
  };
  // Equal transfers may be distinct recorded events. Each record is listed once.
  assert.deepEqual(amounts(invoke, recipient), [
    ["0.000000123", "XLM"],
    ["2.0000001", `USDC:${issuer}`],
    ["7.0000000", "XLM"],
    ["0.000000123", "XLM"],
  ]);
  assert.equal(operationValuation(invoke, recipient)[2].label, "Reported Soroban transfer 3 of 4");
  assert.deepEqual(amounts({ ...invoke, transaction_successful: false }), []);
  assert.deepEqual(amounts({ ...invoke, asset_balance_changes: undefined }), []);
});
