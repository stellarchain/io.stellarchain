// What a transaction did, as the line its page shows. Requirements:
// 1. An issued asset is named with its issuer beside its code, as `assetWithIssuer` writes it, so a
//    line cut short loses its last party before it loses what the asset is.
// 2. The native asset has no issuer; an identity that cannot be read names none.
// 3. An asset named twice carries its issuer once; two issuers of one code read differently.
// 4. Amounts are exact, the code keeps the whole identity in its title, and the line holds no links.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ActionSentence } from "../src/components/explorer/action-sentence";
import type { AccountActionPart } from "../src/lib/entity-breakdown";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";
import { operationSentence } from "../src/lib/transaction-action";

const SOURCE = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const RECIPIENT = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const CIRCLE = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;

const html = (parts: AccountActionPart[]) => renderToStaticMarkup(createElement(ActionSentence, { parts }));
const line = (parts: AccountActionPart[]) => html(parts).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
const text = (value: string): AccountActionPart => ({ kind: "text", text: value });
const amount = (value: string, asset: string): AccountActionPart => ({ kind: "amount", amount: value, asset });
const to = (id: string): AccountActionPart => ({ kind: "entity", id, entity: "account" });

/** A payment from SOURCE to RECIPIENT, as Orion reports one; native unless an asset is given. */
const payment = (extra: Record<string, unknown> = {}) => ({
  id: "1", paging_token: "1", type: "payment", type_i: 1, source_account: SOURCE, transaction_hash: "a".repeat(64),
  transaction_successful: true, created_at: "2026-11-07T23:25:42Z", from: SOURCE, to: RECIPIENT, amount: "2.0000000",
  asset_type: "native", ...extra,
}) as EvidenceOperation;
const usdc = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: CIRCLE };

test("a payment of an issued asset names its issuer beside its code, before the destination", () => {
  const { parts } = operationSentence(payment({ ...usdc, amount: "1234.5678901" }), SOURCE);
  assert.equal(line(parts), `Sent 1,234.5678901 USDC (${short(CIRCLE)}) to ${short(RECIPIENT)}`);
  // The code is not cut from its identity: the whole of it is the code's title.
  assert.match(html(parts), new RegExp(`title="USDC:${CIRCLE}"[^>]*>USDC<`));
});

test("the native asset is named by its code alone", () => {
  assert.equal(line(operationSentence(payment(), SOURCE).parts), `Sent 2 XLM to ${short(RECIPIENT)}`);
});

test("a path payment names each issued asset's issuer where that asset appears", () => {
  const path = payment({ ...usdc, type: "path_payment_strict_send", amount: "5.0000000", source_amount: "20.0000000", source_asset_type: "native" });
  assert.equal(line(operationSentence(path, SOURCE).parts), `Sent 20 XLM → 5 USDC (${short(CIRCLE)}) to ${short(RECIPIENT)} via path payment`);
});

test("an identity that cannot be read names no issuer", () => {
  assert.equal(line([text("Sent"), amount("1.0000000", "USDC"), text("to"), to(RECIPIENT)]), `Sent 1 USDC to ${short(RECIPIENT)}`);
  assert.equal(line([text("Sent"), amount("1.0000000", "USDC:not-an-account"), text("to"), to(RECIPIENT)]), `Sent 1 USDC to ${short(RECIPIENT)}`);
});

test("an asset named twice carries its issuer once", () => {
  const usdc = `USDC:${CIRCLE}`;
  assert.equal(
    line([text("Sent"), amount("10.0000000", usdc), text("to"), to(RECIPIENT), text("· received"), amount("9.9000000", usdc)]),
    `Sent 10 USDC (${short(CIRCLE)}) to ${short(RECIPIENT)} · received 9.9 USDC`,
  );
});

test("two issuers of one code read differently", () => {
  assert.equal(
    line([text("Sent"), amount("10.0000000", `USDC:${CIRCLE}`), text("· received"), amount("9.9000000", `USDC:${OTHER}`)]),
    `Sent 10 USDC (${short(CIRCLE)}) · received 9.9 USDC (${short(OTHER)})`,
  );
});

test("amounts are exact and grouped, and the line holds no links", () => {
  const parts = [text("Sent"), amount("12345678901.0000001", `USDC:${CIRCLE}`), text("to"), to(RECIPIENT)];
  assert.equal(line(parts), `Sent 12,345,678,901.0000001 USDC (${short(CIRCLE)}) to ${short(RECIPIENT)}`);
  assert.doesNotMatch(html(parts), /<a\b/);
});

test("a function is code, and parts are joined by single spaces", () => {
  const parts: AccountActionPart[] = [text("Invoked"), { kind: "function", text: "harvest()" }, text("on"), { kind: "entity", id: "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3", entity: "contract" }];
  assert.equal(line(parts), "Invoked harvest() on CBGS…KKY3");
  assert.match(html(parts), /<code[^>]*>harvest\(\)<\/code>/);
});
