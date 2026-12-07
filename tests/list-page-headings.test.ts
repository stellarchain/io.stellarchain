import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ListPageFallback } from "../src/components/explorer/list-page-fallback";
import { PAGE_INTROS } from "../src/lib/page-intros";

// These pages read the URL's search params, so their body renders in the browser.
// The heading must not wait for it: it is the largest text on the page.
const routes: Record<string, keyof typeof PAGE_INTROS> = {
  transactions: "transactions",
  operations: "operations",
  ledgers: "ledgers",
  accounts: "accounts",
  assets: "assets",
  contracts: "contracts",
  "liquidity-pools": "pools",
  "claimable-balances": "claims",
  search: "search",
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

test("every list page has an opening, and every opening belongs to a list page", () => {
  assert.deepEqual(Object.values(routes).sort(), Object.keys(PAGE_INTROS).sort());
});

for (const [route, key] of Object.entries(routes)) {
  test(`/${route} prerenders its own heading while the browser reads the URL`, () => {
    const source = readFileSync(new URL(`../src/app/${route}/page.tsx`, import.meta.url), "utf8");
    assert.match(source, new RegExp(`<Suspense fallback=\\{<ListPageFallback intro=\\{PAGE_INTROS\\.${key}\\}`));
  });
}

for (const [key, intro] of Object.entries(PAGE_INTROS)) {
  test(`the ${key} first frame states the page's title and orientation as text`, () => {
    const html = renderToStaticMarkup(createElement(ListPageFallback, { intro }));
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    assert.match(html, new RegExp(`<h1[^>]*>${intro.title}</h1>`));
    assert.ok(text(html).includes(intro.description));
    // The accent is decorative: the heading's accessible name is the title alone.
    assert.match(html, new RegExp(`<span aria-hidden="true"[^>]*>${intro.accent}</span>`));
    assert.match(html, new RegExp(`role="status" aria-label="Loading ${intro.title}"`));
  });
}

// Transactions and Operations open on their records, so their first frame is the list's shape, not a board's.
const RECORDS_FIRST = new Set(["transactions", "operations"]);

for (const route of Object.keys(routes)) {
  test(`/${route} paints the shape of the view it opens on`, () => {
    const source = readFileSync(new URL(`../src/app/${route}/page.tsx`, import.meta.url), "utf8");
    assert.equal(/<ListPageFallback [^>]*view="records"/.test(source), RECORDS_FIRST.has(route));
  });
}

test("a records-first opening states the same heading over the list's shape", () => {
  for (const key of RECORDS_FIRST) {
    const intro = PAGE_INTROS[key as keyof typeof PAGE_INTROS];
    const html = renderToStaticMarkup(createElement(ListPageFallback, { intro, view: "records" }));
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    assert.match(html, new RegExp(`<h1[^>]*>${intro.title}</h1>`));
    assert.ok(text(html).includes(intro.description));
    assert.match(html, new RegExp(`role="status" aria-label="Loading ${intro.title}"`));
    assert.ok(text(html).includes(`Loading ${intro.title}…`));
    // Ten rows in a card, as the loading list has, and no board.
    assert.equal(html.match(/sm:h-11/g)?.length, 10);
    assert.match(html, /data-slot="card"/);
    assert.doesNotMatch(html, /class="bento"/);
  }
  // Every other list page keeps the board.
  assert.match(renderToStaticMarkup(createElement(ListPageFallback, { intro: PAGE_INTROS.ledgers })), /class="bento"/);
});

test("an opening is one short title, an accent and one sentence of orientation", () => {
  for (const intro of Object.values(PAGE_INTROS)) {
    assert.ok(intro.title.length > 0 && intro.title.length <= 32);
    assert.ok(intro.accent.length > 0 && intro.accent.length <= 32);
    assert.ok(intro.description.length >= 40 && intro.description.length <= 160);
  }
});
