import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { staleReferenceNote } from "../src/lib/cex-reference";

const quote = { last_updated_at: "2026-12-07T12:01:00Z" };

test("a current quote needs no note", () => {
  assert.equal(staleReferenceNote(quote, false), null);
  assert.equal(staleReferenceNote(quote, false, true), null);
});

test("a stale reference says so in words, with the time it was last updated", () => {
  assert.equal(staleReferenceNote(quote, true), "stale reference · 07 Dec 2026, 12:01:00 UTC");
});

test("a cell with room for one word still says the reference is stale", () => {
  assert.equal(staleReferenceNote(quote, true, true), "stale");
});

test("no quote means there is nothing to qualify", () => {
  assert.equal(staleReferenceNote(undefined, true), null);
  assert.equal(staleReferenceNote(null, true, true), null);
});

// The note has to be rendered as text. A `title` alone is hover-only, so each
// figure that uses the quote must put the note in its content.
const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the market page prints the stale note beside its USD reference", () => {
  const page = source("components/explorer/market-detail.tsx");
  assert.match(page, /const staleReference = staleReferenceNote\(xlm, cex\.quoteStale\)/);
  assert.match(page, />≈ \{marketUsdDisplay\(usd\)\} ·\{staleReference \? ` \$\{staleReference\} ·` : ""\}<\/span>/);
});

test("the market activity tile prints the stale note in its label and drops the stale 24h move", () => {
  const widget = source("widgets/stellar/market-activity.tsx");
  assert.match(widget, /const stale = staleReferenceNote\(usd, cex\.quoteStale, true\)/);
  assert.match(widget, /const moved = stale \? null : /);
  assert.match(widget, /\{stale && \(\s*<span[^>]*>\s*<span[^>]*>Stale reference<\/span>\s*<span[^>]*>\{stale\}<\/span>/);
});

test("the XLM supply estimate prints the stale note in its line", () => {
  const widget = source("widgets/stellar/richlist-supply.tsx");
  assert.match(widget, /per XLM\$\{priceStale \? " · stale reference" : ""\}`/);
  assert.match(source("components/explorer/rich-list-page.tsx"), /priceStale=\{prices\.quoteStale\}/);
});
