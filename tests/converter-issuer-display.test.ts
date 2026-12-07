// The converter shows an issued asset's issuer wherever the asset is offered
// or shown as the chosen unit: shortened on screen, whole in the title.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitIssuer } from "../src/components/explorer/converter-unit-picker";
import { XLM_UNIT, type ConverterUnit } from "../src/lib/converter";
import { ConverterUnitsWidget, type ConverterUnitRow } from "../src/widgets/stellar/converter-units";

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER = "GC33QUM35DONISNWLDPALVMIKGPT3MNDU3NJVNKR7K4NG3RWTKKBUQZA";
const asset = (id: string): ConverterUnit => ({ kind: "asset", id });
const issuerOf = (unit: ConverterUnit) => renderToStaticMarkup(createElement(UnitIssuer, { unit }));

test("an issued unit prints its shortened issuer and keeps the whole issuer in the title", () => {
  const html = issuerOf(asset(`USDC:${ISSUER}`));
  assert.match(html, /data-slot="unit-issuer"/);
  assert.match(html, new RegExp(`title="${ISSUER}"`));
  assert.match(html, />GA5Z…KZVN</);
});

test("two assets with one code read differently", () => {
  const first = issuerOf(asset(`USDC:${ISSUER}`)), second = issuerOf(asset(`USDC:${OTHER}`));
  assert.notEqual(first, second);
  assert.match(second, />GC33…UQZA</);
});

test("XLM and a quoted currency have no issuer to show", () => {
  assert.equal(issuerOf(XLM_UNIT), "");
  assert.equal(issuerOf(asset("native")), "");
  assert.equal(issuerOf({ kind: "reference", code: "USD" }), "");
});

const row = (fields: Partial<ConverterUnitRow>): ConverterUnitRow => ({
  key: "row", glyph: null, code: "USDC", name: "USD Coin", value: "12.50", loading: false, active: false, pick: () => {}, ...fields,
});

test("the list of other units names an issued row's issuer and leaves the others bare", () => {
  const html = renderToStaticMarkup(createElement(ConverterUnitsWidget, {
    amount: "100 XLM",
    rows: [
      row({ key: "usdc", issuer: ISSUER }),
      row({ key: "fake", issuer: OTHER }),
      row({ key: "usd", code: "USD", name: "US Dollar" }),
    ],
  }));
  assert.match(html, new RegExp(`title="${ISSUER}"[^>]*>GA5Z…KZVN<`));
  assert.match(html, new RegExp(`title="${OTHER}"[^>]*>GC33…UQZA<`));
  // Exactly the two issued rows carry an issuer.
  assert.equal(html.match(/…/g)?.length, 2);
});
