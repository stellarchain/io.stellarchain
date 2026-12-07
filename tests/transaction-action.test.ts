// What a transaction did, as its page's first statement.
// 1. One operation is its own sentence, in the words its row prints: an invocation names the function and
//    the contract; a payment names the exact amount, the whole asset and the destination.
// 2. Several operations are counted by kind. The first one is kept apart and never stands for the set.
// 3. A failed transaction says what it attempted.
// 4. The sentence is told from the transaction's source account; the account that paid a fee bump is not in it.
// 5. Nothing is stated while the operations are loading, unavailable or incomplete.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, nativeToScVal } from "@stellar/stellar-sdk/base";
import { accountOperationPresentation } from "../src/lib/entity-breakdown";
import { ACTION_UNKNOWN, operationKinds, operationSentence, transactionAction } from "../src/lib/transaction-action";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";

const SOURCE = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const RECIPIENT = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const OTHER = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const CIRCLE = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const CONTRACT = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";

const base: EvidenceOperation = {
  id: "282578800148481", type: "payment", source_account: SOURCE, transaction_hash: "a".repeat(64), transaction_successful: true,
};
const usdc = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: CIRCLE };
const payment = (extra: Record<string, unknown> = {}): EvidenceOperation =>
  ({ ...base, from: SOURCE, to: RECIPIENT, amount: "10.0000000", asset_type: "native", ...extra });
const invocation = (name: string, extra: Record<string, unknown> = {}): EvidenceOperation => ({
  ...base, type: "invoke_host_function", function: "HostFunctionTypeHostFunctionTypeInvokeContract",
  parameters: [
    { type: "Address", value: new Address(CONTRACT).toScVal().toXdr("base64") },
    { type: "Sym", value: nativeToScVal(name, { type: "symbol" }).toXdr("base64") },
  ],
  ...extra,
});
const failed = (op: EvidenceOperation): EvidenceOperation => ({ ...op, transaction_successful: false });
const tx = { successful: true, source_account: SOURCE };
const complete = (...records: EvidenceOperation[]) => ({ records, complete: true });
const known = (records: EvidenceOperation[], successful = true) => {
  const action = transactionAction({ ...tx, successful }, complete(...records), false);
  assert.equal(action.state, "known");
  if (action.state !== "known") throw new Error("unreachable");
  return action;
};
const words = (records: EvidenceOperation[], successful = true) => known(records, successful).description;

// --- 1. One operation

test("an invocation names the function and the contract, and claims nothing about a transfer", () => {
  const action = known([invocation("plant")]);
  assert.deepEqual(action.parts, [
    { kind: "text", text: "Invoked" },
    { kind: "function", text: "plant()" },
    { kind: "text", text: "on" },
    { kind: "entity", id: CONTRACT, entity: "contract" },
  ]);
  assert.equal(action.description, `Invoked plant() on ${CONTRACT}`);
  // A function called `transfer` is still only a call: no amount, asset or recipient is read into it.
  assert.equal(words([invocation("transfer")]), `Invoked transfer() on ${CONTRACT}`);
  assert.equal(known([invocation("transfer")]).parts.some(part => part.kind === "amount"), false);
});

test("a payment names its exact amount, the whole asset and the destination", () => {
  const action = known([payment({ ...usdc, amount: "1234.5678901" })]);
  assert.deepEqual(action.parts, [
    { kind: "text", text: "Sent" },
    { kind: "amount", amount: "1234.5678901", asset: `USDC:${CIRCLE}` },
    { kind: "text", text: "to" },
    { kind: "entity", id: RECIPIENT, entity: "account" },
  ]);
  assert.equal(action.description, `Sent 1234.5678901 USDC:${CIRCLE} to ${RECIPIENT}`);
  assert.equal(words([payment()]), `Sent 10.0000000 XLM to ${RECIPIENT}`);
});

test("two issuers of one code are two different statements", () => {
  const real = words([payment(usdc)]), other = words([payment({ ...usdc, asset_issuer: OTHER })]);
  assert.notEqual(real, other);
  assert.match(other, new RegExp(`USDC:${OTHER}`));
});

test("a path payment names both legs and that it took a path", () => {
  const path = payment({ ...usdc, type: "path_payment_strict_send", amount: "5.0000000", source_amount: "20.0000000", source_asset_type: "native" });
  assert.equal(words([path]), `Sent 20.0000000 XLM → 5.0000000 USDC:${CIRCLE} to ${RECIPIENT} via path payment`);
});

test("a new account is named with what funded it", () => {
  const funding = { ...base, type: "create_account", account: RECIPIENT, starting_balance: "1.0000001" };
  assert.equal(words([funding]), `Created ${RECIPIENT} · funded with 1.0000001 XLM`);
});

test("an operation whose row leaves its type to a tag names the type itself", () => {
  const trust = { ...base, type: "change_trust", limit: "1000.0000000", ...usdc };
  assert.equal(words([trust]), `Change trustline · USDC · limit 1000.0000000 · issuer ${CIRCLE}`);
  assert.deepEqual(known([trust]).parts.at(-1), { kind: "entity", id: CIRCLE, entity: "account" });
  assert.equal(words([{ ...base, type: "manage_data", name: "config.memo_required", value: "MQ==" }]), "Manage account data · config.memo_required");
});

test("a clawback is led by who acted, and names the account the asset was taken from", () => {
  const clawback = { ...base, type: "clawback", from: RECIPIENT, amount: "3.0000000", ...usdc };
  assert.equal(words([clawback]), `Claw back asset · 3.0000000 USDC · issuer ${CIRCLE} · from ${RECIPIENT}`);
  // Signed by another account, that account leads: never the one the asset was taken from.
  assert.equal(words([{ ...clawback, source_account: OTHER }]), `${OTHER} · Claw back asset · 3.0000000 USDC · issuer ${CIRCLE} · from ${RECIPIENT}`);
  assert.equal(words([failed({ ...clawback, source_account: OTHER })], false), `${OTHER} attempted: Claw back asset · 3.0000000 USDC · issuer ${CIRCLE} · from ${RECIPIENT}`);
  // The row keeps its own words, under its tag.
  assert.equal(accountOperationPresentation(clawback, SOURCE).description, `${RECIPIENT} 3.0000000 USDC · issuer ${CIRCLE}`);
});

test("an operation described by its type alone is named once", () => {
  assert.equal(words([{ ...base, type: "set_options", home_domain: "example.org" }]), "Set account options");
  assert.equal(words([{ ...base, type: "manage_sell_offer", amount: "1.0000000", price: "2.0000000" }]), "Manage sell offer");
  assert.equal(words([{ ...base, type: "some_future_operation" }]), "Some future operation");
});

test("an amount the record does not carry exactly is called unavailable, never printed", () => {
  assert.equal(words([payment({ amount: "0.00000001" })]), `Sent amount unavailable to ${RECIPIENT}`);
  const clawback = { ...base, type: "clawback", from: RECIPIENT, amount: "1e3", ...usdc };
  assert.equal(words([clawback]), `Claw back asset · Amount unavailable · from ${RECIPIENT}`);
});

test("the sentence is the row's own words: only the capital and the type's name are added", () => {
  for (const op of [payment(), payment(usdc), invocation("plant"), { ...base, type: "create_account", account: RECIPIENT, starting_balance: "5.0000000" }]) {
    const row = accountOperationPresentation(op, SOURCE);
    const sentence = operationSentence(op, SOURCE);
    assert.equal(sentence.description, row.description.replace(/^./, letter => letter.toUpperCase()));
    assert.deepEqual(sentence.parts.slice(1), row.parts.slice(1));
  }
  const trust = { ...base, type: "change_trust", limit: "1.0000000", ...usdc };
  assert.equal(operationSentence(trust, SOURCE).description, "Change trustline · " + accountOperationPresentation(trust, SOURCE).description);
});

// --- 2. Several operations

test("several operations of one kind are counted under the kind's name", () => {
  const batch = Array.from({ length: 49 }, (_, index) => payment({ id: String(BigInt(base.id) + BigInt(index)) }));
  const action = known(batch);
  assert.deepEqual(action.parts, [{ kind: "text", text: "49 Payment operations" }]);
  assert.equal(action.description, "49 Payment operations");
});

test("several kinds are listed most frequent first, and equal counts keep their order of appearance", () => {
  const trust = { ...base, type: "change_trust", limit: "1.0000000", ...usdc };
  const offer = { ...base, type: "manage_buy_offer" };
  assert.equal(words([trust, payment(), offer, payment()]), "4 operations: Payment ×2, Change trust, Buy offer");
  assert.equal(words([offer, trust]), "2 operations: Buy offer, Change trust");
});

test("operation types that share a name are counted together", () => {
  const send = payment({ type: "path_payment_strict_send", source_amount: "1.0000000", source_asset_type: "native" });
  const receive = payment({ type: "path_payment_strict_receive", source_amount: "1.0000000", source_asset_type: "native" });
  assert.equal(words([send, receive]), "2 Path payment operations");
  assert.equal(words([{ ...base, type: "bump_footprint_expiration" }, { ...base, type: "extend_footprint_ttl" }]), "2 Extend TTL operations");
});

test("the Operations cell and the headline count kinds with one rule", () => {
  const types = ["payment", "change_trust", "payment", "path_payment_strict_send", "path_payment_strict_receive"];
  assert.deepEqual(operationKinds(types), [["Payment", 2], ["Path payment", 2], ["Change trust", 1]]);
  assert.equal(words(types.map(type => ({ ...base, type }))), "5 operations: Payment ×2, Path payment ×2, Change trust");
  assert.deepEqual(operationKinds([]), []);
});

test("the first of several operations is kept apart and never stands for the set", () => {
  const action = known([payment(usdc), invocation("plant"), payment()]);
  assert.equal(action.description, "3 operations: Payment ×2, Invoke");
  assert.equal(action.first.description, `Sent 10.0000000 USDC:${CIRCLE} to ${RECIPIENT}`);
  assert.equal(action.parts.some(part => part.kind === "amount" || part.kind === "entity"), false);
  // With one operation the two are the same statement.
  const single = known([payment()]);
  assert.deepEqual(single.first, { parts: single.parts, description: single.description });
});

// --- 3. A failed transaction

test("a failed transaction says what it attempted", () => {
  assert.equal(words([failed(invocation("plant"))], false), `Attempted to invoke plant() on ${CONTRACT}`);
  assert.equal(words([failed(payment(usdc))], false), `Attempted to send 10.0000000 USDC:${CIRCLE} to ${RECIPIENT}`);
  const trust = failed({ ...base, type: "change_trust", limit: "1.0000000", ...usdc });
  assert.equal(words([trust], false), `Attempted: Change trustline · USDC · limit 1.0000000 · issuer ${CIRCLE}`);
  assert.equal(words([failed({ ...base, type: "set_options" })], false), "Attempted: Set account options");
  assert.equal(words([failed(payment()), failed(payment()), failed(invocation("plant"))], false), "Attempted 3 operations: Payment ×2, Invoke");
  assert.equal(words([failed(payment()), failed(payment())], false), "Attempted 2 Payment operations");
});

// --- 4. Whose transaction it is

test("the sentence is told from the transaction's source, whoever paid a fee bump", () => {
  const bumped = { ...tx, fee_account: OTHER, inner_transaction: { hash: "b".repeat(64) }, fee_bump_transaction: { hash: "c".repeat(64) } };
  const action = transactionAction(bumped, complete(payment()), false);
  assert.equal(action.state === "known" && action.description, `Sent 10.0000000 XLM to ${RECIPIENT}`);
  assert.equal(JSON.stringify(action).includes(OTHER), false);
});

test("an operation with a source of its own names that account first", () => {
  const delegated = payment({ source_account: OTHER, from: OTHER });
  const action = known([delegated]);
  assert.deepEqual(action.parts[0], { kind: "entity", id: OTHER, entity: "account" });
  assert.equal(action.description, `${OTHER} sent 10.0000000 XLM to ${RECIPIENT}`);
  // Paid to the transaction's own source, it is something that account received.
  assert.equal(words([payment({ source_account: OTHER, from: OTHER, to: SOURCE })]), `Received 10.0000000 XLM from ${OTHER}`);
});

// --- 5. When nothing can be stated

test("nothing is stated while the operations are loading, unavailable or incomplete", () => {
  assert.deepEqual(transactionAction(tx, undefined, true), { state: "loading" });
  assert.deepEqual(transactionAction(tx, undefined, false), { state: "unavailable" });
  // Some of the transaction's operations: a summary of these would be a guess about the rest.
  assert.deepEqual(transactionAction(tx, { records: [payment()], complete: false }, false), { state: "incomplete" });
  assert.deepEqual(transactionAction(tx, { records: [], complete: false }, false), { state: "incomplete" });
  assert.deepEqual(transactionAction(tx, { records: [], complete: true }, false), { state: "unavailable" });
  // A page that is being read again keeps what it has already admitted.
  assert.equal(transactionAction(tx, complete(payment()), true).state, "known");
});

test("what stands in for the action never reads as something the transaction did", () => {
  assert.deepEqual(ACTION_UNKNOWN, {
    loading: "Loading operation details…",
    unavailable: "Operation details unavailable",
    incomplete: "Operation details incomplete",
  });
});
