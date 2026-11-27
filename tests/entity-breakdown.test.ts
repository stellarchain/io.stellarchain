import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountReservePosition,
  summarizeLedgerFees,
  operationFamily,
  operationTitle,
} from "../src/lib/entity-breakdown";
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
        balances: [{ asset_type: "native", balance: "0.5" }],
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
  const account = {
    subentry_count: 1,
    balances: [{ asset_type: "native", balance: "2.0000000", selling_liabilities: "0.1000000" }],
  };
  assert.equal(accountReservePosition(account, 5000000).availablePercent, 20);
  assert.equal(accountReservePosition(account).availablePercent, null);
  assert.equal(accountReservePosition({ ...account, balances: [{ asset_type: "native", balance: "0" }] }, 5000000).availablePercent, 0);
  assert.equal(accountReservePosition({ ...account, balances: [{ asset_type: "native", balance: "2.0009919" }] }, 5000000).availablePercent, 25.04);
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
