import { test } from "node:test";
import assert from "node:assert/strict";
import { Address, nativeToScVal } from "@stellar/stellar-sdk/base";
import {
  accountOperationPresentation,
  accountReservePosition,
  summarizeLedgerFees,
  operationDescription,
  operationFamily,
  operationTitle,
} from "../src/lib/entity-breakdown";
import { OPERATION_COLUMNS } from "../src/lib/export-columns";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";
test("account reserve and available amounts use exact base units, including sponsorship and liabilities", () => {
  const p = accountReservePosition(
    {
      subentry_count: 1,
      num_sponsoring: 2,
      num_sponsored: 1,
      balances: [
        {
          asset_type: "native",
          balance: "9007199254740993.0000001",
          selling_liabilities: "0.0000001",
        },
      ],
    },
    5000000,
  );
  assert.equal(p.reserve, "2");
  assert.equal(p.available, "9007199254740991");
  assert.equal(
    accountReservePosition(
      {
        subentry_count: 0,
        num_sponsoring: 0,
        num_sponsored: 0,
        balances: [{ asset_type: "native", balance: "0.5", selling_liabilities: "0.0000000" }],
      },
      5000000,
    ).available,
    "0",
  );
  assert.equal(
    accountReservePosition({ subentry_count: 0, balances: [] }, 5000000)
      .available,
    null,
  );
});
test("available XLM share includes reserves and selling liabilities without treating missing reserve data as zero", () => {
  // Sponsorship counts and liabilities are reported, as zeros: their absence is covered in account-absent-fields.test.ts.
  const account = {
    subentry_count: 1,
    num_sponsoring: 0,
    num_sponsored: 0,
    balances: [{ asset_type: "native", balance: "2.0000000", selling_liabilities: "0.1000000" }],
  };
  assert.equal(accountReservePosition(account, 5000000).availablePercent, 20);
  assert.equal(accountReservePosition(account).availablePercent, null);
  assert.equal(accountReservePosition({ ...account, balances: [{ asset_type: "native", balance: "0", selling_liabilities: "0.0000000" }] }, 5000000).availablePercent, 0);
  assert.equal(accountReservePosition({ ...account, balances: [{ asset_type: "native", balance: "2.0009919", selling_liabilities: "0.0000000" }] }, 5000000).availablePercent, 25.04);
});
test("ledger fee sums preserve paid stroops and report incomplete record coverage", () => {
  const rows = [
    { hash: "a", fee_charged: "9007199254740993" },
    { hash: "b", fee_charged: "1" },
    { hash: "a", fee_charged: "9007199254740993" },
  ];
  assert.deepEqual(summarizeLedgerFees(rows, 2), {
    stroops: "9007199254740994",
    records: 2,
    complete: true,
  });
  assert.equal(summarizeLedgerFees(rows, 3).complete, false);
});
test("operation families and readable labels remain Stellar-specific", () => {
  assert.equal(operationFamily("invoke_host_function"), "contracts");
  assert.equal(operationFamily("path_payment_strict_send"), "payments");
  assert.equal(operationFamily("create_claimable_balance"), "payments");
  assert.equal(operationFamily("manage_sell_offer"), "trading");
  assert.equal(operationTitle("invoke_host_function"), "Invoke contract");
  assert.equal(operationTitle("set_options"), "Set account options");
});

const sourceOperation: EvidenceOperation = {
  id: "282196926354292737",
  type: "payment",
  source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  transaction_hash: "a".repeat(64),
  asset_type: "native",
};

test("operation and export summaries withhold invalid Classic amounts while retaining source values", () => {
  const summary = OPERATION_COLUMNS.find(column => column.header === "summary")!;
  for (const type of ["payment", "path_payment_strict_send", "path_payment_strict_receive", "clawback"]) {
    for (const transaction_successful of [true, false]) {
      for (const amount of ["0.00000001", "-1", "1e2"]) {
        const record = Object.freeze({ ...sourceOperation, type, transaction_successful, amount });
        assert.deepEqual(operationDescription(record), { text: "Amount unavailable", action: operationTitle(type) });
        assert.equal(summary.value(record), "Amount unavailable");
        assert.equal(record.amount, amount);
      }
    }
  }
});

test("operation summaries preserve the exact spelling of valid amounts and non-Classic evidence", () => {
  for (const transaction_successful of [true, false]) {
    for (const amount of ["0", "0001.0000001", "900719925.4740993"]) {
      const record = { ...sourceOperation, transaction_successful, amount };
      assert.deepEqual(operationDescription(record), { text: `${amount} XLM`, action: "Payment" });
    }
  }
  const amount = "0.000000010000000001";
  const contract = { ...sourceOperation, type: "invoke_host_function", amount };
  assert.deepEqual(operationDescription(contract), { text: `${amount} XLM`, action: "Invoke contract" });
});

test("operation and export summaries use the admitted path destination without substituting the source", () => {
  const summary = OPERATION_COLUMNS.find(column => column.header === "summary")!;
  const path = { ...sourceOperation, type: "path_payment_strict_send", transaction_successful: true,
    amount: "1.0000000", destination_min: "1.0000001", source_amount: "2.0000001", source_asset_type: "native" };
  for (const op of [path, { ...path, amount: "0.0000000", transaction_successful: false }]) {
    assert.equal(operationDescription(op).text, "Amount unavailable");
    assert.equal(summary.value(op), "Amount unavailable");
  }
  const agreeing = { ...path, amount: "01.0000001", send_amount: "2.0000000" };
  assert.equal(operationDescription(agreeing).text, "01.0000001 XLM");
  const attempted = { ...path, type: "path_payment_strict_receive", transaction_successful: false, source_amount: "0.0000000" };
  assert.equal(operationDescription(attempted).text, "1.0000000 XLM");
});

test("operation summaries distinguish attempted funding and withhold invalid starting balances", () => {
  const funding = { ...sourceOperation, type: "create_account", starting_balance: "1.0000001" };
  assert.deepEqual(operationDescription({ ...funding, transaction_successful: true }), {
    text: "Funded account with 1.0000001 XLM", action: "Create account",
  });
  assert.deepEqual(operationDescription({ ...funding, transaction_successful: false }), {
    text: "Attempted to fund account with 1.0000001 XLM", action: "Create account",
  });
  assert.deepEqual(operationDescription(funding), {
    text: "Account funding of 1.0000001 XLM", action: "Create account",
  });
  for (const starting_balance of ["0.00000001", "-1", "1e2", undefined]) {
    assert.deepEqual(operationDescription({ ...funding, starting_balance }), {
      text: "Amount unavailable", action: "Create account",
    });
  }
});

const source = sourceOperation.source_account;
const recipient = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";

test("account activity describes unobserved payments and path legs without a committed result", () => {
  const payment = { ...sourceOperation, from: source, to: recipient, amount: "1.0000001" };
  const incoming = accountOperationPresentation(payment, recipient);
  assert.equal(incoming.description, `payment of 1.0000001 XLM from ${source}`);
  assert.equal(incoming.delta, null);
  assert.equal(incoming.direction, "incoming");
  const outgoing = accountOperationPresentation(payment, source);
  assert.equal(outgoing.description, `payment of 1.0000001 XLM to ${recipient}`);
  assert.equal(outgoing.delta, null);
  assert.equal(outgoing.direction, "outgoing");
  for (const type of ["path_payment_strict_send", "path_payment_strict_receive"]) {
    const path = { ...payment, type, source_amount: "2.0000001", source_asset_type: "native" };
    const row = accountOperationPresentation(path, source);
    assert.equal(row.description, `payment of 2.0000001 XLM → 1.0000001 XLM to ${recipient} via path payment`);
    assert.equal(row.delta, null);
    assert.ok(row.parts.some(part => part.kind === "entity" && part.id === recipient));
  }
});

test("account activity keeps contract evidence without claiming an unobserved invocation completed", () => {
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const record = {
    ...sourceOperation, type: "invoke_host_function", function: "invoke_contract",
    parameters: [
      { type: "Address", value: new Address(contract).toScVal().toXdr("base64") },
      { type: "Symbol", value: nativeToScVal("inspect", { type: "symbol" }).toXdr("base64") },
    ],
  };
  const row = accountOperationPresentation(record, source);
  assert.equal(row.description, `call to inspect() on ${contract}`);
  assert.deepEqual(row.parts.at(-1), { kind: "entity", id: contract, entity: "contract" });
  assert.equal(row.delta, null);
  assert.equal(accountOperationPresentation({ ...record, transaction_successful: true }, source).description, `invoked inspect() on ${contract}`);
  assert.equal(accountOperationPresentation({ ...record, transaction_successful: false }, source).description, `attempted to invoke inspect() on ${contract}`);
});

test("account activity keeps starting balance evidence neutral while funding result is unavailable", () => {
  const funding = { ...sourceOperation, type: "create_account", account: recipient, starting_balance: "1.0000001" };
  const incoming = accountOperationPresentation(funding, recipient);
  assert.equal(incoming.description, `account funding of 1.0000001 XLM by ${source}`);
  assert.equal(incoming.delta, null);
  const outgoing = accountOperationPresentation(funding, source);
  assert.equal(outgoing.description, `account creation for ${recipient} · starting balance 1.0000001 XLM`);
  assert.equal(outgoing.delta, null);
  assert.deepEqual(outgoing.parts[1], { kind: "entity", id: recipient, entity: "account" });
  assert.equal(accountOperationPresentation({ ...funding, transaction_successful: true }, source).description, `created ${recipient} · funded with 1.0000001 XLM`);
  assert.equal(accountOperationPresentation({ ...funding, transaction_successful: false }, source).description, `attempted to create ${recipient} · funded with 1.0000001 XLM`);
});

test("fee bump and Soroban envelope details distinguish budgets from paid fees", async () => {
  const { decodeEnvelopeDetails } = await import("../src/lib/envelope-details");
  const { readFileSync } = await import("node:fs");
  const fixture = JSON.parse(
    readFileSync(
      new URL("./fixtures/stellar-fee-bump.json", import.meta.url),
      "utf8",
    ),
  );
  const d = decodeEnvelopeDetails(fixture.envelope_xdr);
  assert.equal(d?.feeBump, true);
  assert.equal(d?.maxFee, "150991");
  assert.equal(d?.innerMaxFee, "150790");
  assert.equal(
    d?.innerHash,
    "06e512a8fea5372b56c7aabdfd6ae74ac5478179d6b9a83e2968631175df0250",
  );
  assert.equal(d?.resources?.instructions, 1023320);
  assert.equal(d?.resources?.writeBytes, 1472);
  assert.equal(d?.resources?.resourceFee, "150790");
  assert.equal(d?.signatures.length, 2);
  assert.equal(decodeEnvelopeDetails("invalid"), null);
});
