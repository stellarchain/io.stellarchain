// The shared small-widget tile. Its figure is given as a reading, so it can
// only draw a number when there is one: loading is a placeholder, an
// unavailable figure is a dash that says why, and zero is a value like any other.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FigureTile, reading } from "../src/widgets/stellar/figure-tile";

type Props = ComponentProps<typeof FigureTile>;
const base = { label: "Operations per ledger", icon: null, tint: "var(--ios-indigo)", title: "Ops per ledger", unit: "ops", note: "Mean of the window" };
const tile = (props: Partial<Props> & Pick<Props, "figure">) => renderToStaticMarkup(createElement(FigureTile, { ...base, ...props }));
// What a reader sees: the rolling digits' shadow template and styles are not text.
const text = (html: string) =>
  html.replace(/<template[\s\S]*?<\/template>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const UNIT = 'class="text-[12px] font-medium text-tertiary"';

test("a reading is loading while its read is pending, even if an earlier value is held", () => {
  assert.deepEqual(reading(12, true, "Unavailable"), { state: "loading" });
  assert.deepEqual(reading(null, true, "Unavailable"), { state: "loading" });
});

test("a read that gave no value, or no finite number, is unavailable for the stated reason", () => {
  for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.deepEqual(reading(value, false, "Fee statistics unavailable"), { state: "unavailable", reason: "Fee statistics unavailable" }, `${value}`);
  }
});

test("zero, negative and boundary numbers, and text are values", () => {
  for (const value of [0, -0.5, -1e9, Number.MAX_SAFE_INTEGER, Number.MIN_VALUE]) {
    assert.deepEqual(reading(value, false, "Unavailable"), { state: "value", value }, `${value}`);
  }
  assert.deepEqual(reading("#3", false, "Unavailable"), { state: "value", value: "#3" });
});

test("while loading the figure is a placeholder in the figure's own row, with no number and no unit", () => {
  const html = tile({ figure: { state: "loading" } });
  assert.match(html, /<span data-slot="skeleton" aria-hidden="true" class="skeleton block rounded-md my-2 h-7 w-20"><\/span>/);
  assert.equal(text(html), "Ops per ledger Mean of the window");
  assert.ok(!html.includes(UNIT), "no unit beside a placeholder");
  assert.doesNotMatch(html, /number-flow/);
});

test("an unavailable figure is a dash, and its reason takes the note's line", () => {
  const html = tile({ figure: { state: "unavailable", reason: "No closed ledgers to count" } });
  assert.equal(text(html), "Ops per ledger — No closed ledgers to count");
  assert.match(html, /<span class="[^"]*py-2[^"]*" title="No closed ledgers to count">—<\/span>/);
  assert.match(html, /<p class="[^"]*" title="No closed ledgers to count">No closed ledgers to count<\/p>/);
  assert.ok(!html.includes(UNIT), "no unit beside a dash");
  assert.doesNotMatch(text(html), /\d|Mean of the window/);
});

test("zero is drawn as a figure with its unit and note, never as a dash", () => {
  const html = tile({ figure: { state: "value", value: 0 } });
  assert.match(html, /<number-flow-react[^>]*>/);
  assert.match(html, /aria-label="0"/);
  assert.ok(html.includes(UNIT) && html.includes(">ops<"));
  assert.match(html, />Mean of the window<\/p>/);
  assert.doesNotMatch(text(html), /—/);
});

test("a number rolls in the format given", () => {
  const html = tile({ figure: { state: "value", value: 0.456 }, format: { style: "percent", maximumFractionDigits: 0 } });
  assert.match(html, /aria-label="46%"/);
});

test("text is shown as written, padded to the rolling digits' row", () => {
  const html = tile({ figure: { state: "value", value: "#3" }, unit: "of 7" });
  assert.match(html, /<span class="text-\[28px\] leading-none font-semibold tracking-tight text-heading min-w-0 truncate py-2 tabular">#3<\/span>/);
  assert.equal(text(html), "Ops per ledger #3 of 7 Mean of the window");
});

test("a widget's own drawing replaces the plain figure for a value only", () => {
  const draw = (value: number | string) => createElement("b", { "data-drawn": "" }, `≈${value}`);
  assert.match(tile({ figure: { state: "value", value: 1234.5 }, draw }), /<b data-drawn="">≈1234.5<\/b>/);
  assert.doesNotMatch(tile({ figure: { state: "loading" }, draw }), /data-drawn/);
  assert.doesNotMatch(tile({ figure: { state: "unavailable", reason: "Gone" }, draw }), /data-drawn/);
});

test("in the narrowest cells a note is dropped, but an unavailable reason is still read out", () => {
  const note = tile({ figure: { state: "value", value: 3 }, tight: true });
  assert.match(note, /<p class="[^"]*@max-\[340px\]:hidden"[^>]*>Mean of the window<\/p>/);
  const reason = tile({ figure: { state: "unavailable", reason: "Count unavailable" }, tight: true });
  assert.match(reason, /<p class="[^"]*@max-\[340px\]:sr-only"[^>]*>Count unavailable<\/p>/);
  assert.doesNotMatch(reason, /@max-\[340px\]:hidden/);
});

test("a widget without a note draws no note line, until its figure is unavailable", () => {
  assert.doesNotMatch(tile({ figure: { state: "value", value: 3 }, note: undefined }), /<p /);
  assert.match(tile({ figure: { state: "unavailable", reason: "Throughput unavailable" }, note: undefined }), /<p [^>]*>Throughput unavailable<\/p>/);
});

test("the widget's foot follows the note, and shell props reach the widget", () => {
  const html = tile({ figure: { state: "value", value: 3 }, className: "col-span-2", children: createElement("div", { "data-foot": "" }) });
  assert.ok(html.indexOf("data-foot") > html.indexOf("Mean of the window"));
  assert.match(html, /<article aria-label="Operations per ledger" class="[^"]*col-span-2/);
});
