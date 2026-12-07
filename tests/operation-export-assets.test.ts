// An asset is its code and its issuer. The operation CSV writes issued assets
// whole, and the screen never leaves a bare code as the only identity.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "../src/lib/csv";
import { accountOperationPresentation, assetIssuerOf, operationDescription, operationExportSummary } from "../src/lib/entity-breakdown";
import { OPERATION_COLUMNS } from "../src/lib/export-columns";
import { UNAVAILABLE_ASSET_IDENTITY, type EvidenceOperation } from "../src/lib/transaction-evidence";

const SOURCE = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const RECIPIENT = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const CIRCLE = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const IMPOSTOR = "GC33QUM35DONISNWLDPALVMIKGPT3MNDU3NJVNKR7K4NG3RWTKKBUQZA";
const base: EvidenceOperation = {
  id: "282578800148481", type: "payment", source_account: SOURCE, transaction_hash: "a".repeat(64),
  transaction_successful: true, created_at: "2026-11-07T22:00:00Z",
};
const issued = (code: string, issuer: string) => ({ asset_type: code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12", asset_code: code, asset_issuer: issuer });
const payment = (asset: Record<string, string>, amount = "10.0000000"): EvidenceOperation => ({ ...base, from: SOURCE, to: RECIPIENT, amount, ...asset });
const summary = OPERATION_COLUMNS.find(column => column.header === "summary")!;

test("the export names an issued asset as CODE:ISSUER", () => {
  assert.equal(summary.value(payment(issued("USDC", CIRCLE))), `10.0000000 USDC:${CIRCLE}`);
  assert.equal(operationExportSummary(payment(issued("LONGASSETCD", CIRCLE))), `10.0000000 LONGASSETCD:${CIRCLE}`);
});

test("two issuers of one code export as different cells", () => {
  const real = summary.value(payment(issued("USDC", CIRCLE))), fake = summary.value(payment(issued("USDC", IMPOSTOR)));
  assert.notEqual(real, fake);
  assert.equal(fake, `10.0000000 USDC:${IMPOSTOR}`);
});

test("the native asset exports as XLM, with no issuer invented for it", () => {
  assert.equal(summary.value(payment({ asset_type: "native" })), "10.0000000 XLM");
});

test("a trustline change and a path payment export the whole asset too", () => {
  const trust = { ...base, type: "change_trust", limit: "1000.0000000", ...issued("USDC", CIRCLE) };
  assert.equal(summary.value(trust), `USDC:${CIRCLE} · limit 1000.0000000`);
  const path = {
    ...payment(issued("USDC", CIRCLE), "5.0000000"), type: "path_payment_strict_send",
    destination_min: "4.0000000", source_amount: "20.0000000", source_asset_type: "native",
  };
  assert.equal(summary.value(path), `5.0000000 USDC:${CIRCLE}`);
});

test("an asset whose reported fields disagree is exported as unavailable, never as a guessed code", () => {
  const conflicting = { ...payment(issued("USDC", CIRCLE)), asset: `USDC:${IMPOSTOR}` };
  assert.equal(summary.value(conflicting), `10.0000000 ${UNAVAILABLE_ASSET_IDENTITY}`);
  assert.equal("asset" in operationDescription(conflicting), false);
});

test("the written CSV carries the issuer in the summary cell", () => {
  const csv = toCsv({ columns: OPERATION_COLUMNS, rows: [payment(issued("USDC", CIRCLE)), payment({ asset_type: "native" })] });
  const [header, first, second] = csv.replace(/^﻿/, "").trim().split(/\r?\n/);
  assert.equal(header.split(",")[4], "summary");
  assert.equal(first.split(",")[4], `10.0000000 USDC:${CIRCLE}`);
  assert.equal(second.split(",")[4], "10.0000000 XLM");
});

test("on screen the code comes with the whole identity, so the issuer can be shown beside it", () => {
  const description = operationDescription(payment(issued("USDC", CIRCLE)));
  assert.deepEqual(description, { text: "10.0000000 USDC", action: "Payment", asset: `USDC:${CIRCLE}` });
  assert.equal(assetIssuerOf(description.asset!), CIRCLE);
  // XLM is complete as a code: nothing is attached to it.
  assert.deepEqual(operationDescription(payment({ asset_type: "native" })), { text: "10.0000000 XLM", action: "Payment" });
});

test("an account's activity row names the issuer of an asset it would otherwise show by code", () => {
  const trust = { ...base, type: "change_trust", limit: "1000.0000000", ...issued("USDC", CIRCLE) };
  const row = accountOperationPresentation(trust, SOURCE);
  assert.equal(row.description, `USDC · limit 1000.0000000 · issuer ${CIRCLE}`);
  assert.deepEqual(row.parts.at(-1), { kind: "entity", id: CIRCLE, entity: "account" });
  // The same code from another issuer reads differently.
  const other = accountOperationPresentation({ ...trust, ...issued("USDC", IMPOSTOR) }, SOURCE);
  assert.notEqual(other.description, row.description);
  // A row that names no issued asset gains nothing.
  const data = accountOperationPresentation({ ...base, type: "manage_data", name: "config" }, SOURCE);
  assert.equal(data.description, "config");
});
