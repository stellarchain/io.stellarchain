// The account's USD total is an estimate from price reads. When a read did not
// complete, or the price is old, the page says so: it never prints "0 priced"
// or a total that looks current.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "../src/components/ui/tooltip";
import type { AccountValuation } from "../src/hooks/use-account-valuation";
import { accountValuationError, accountValuationNote, assetQuotesIncomplete, valueAccountBalances } from "../src/lib/account-balances";
import type { BalanceEntry } from "../src/lib/entity-breakdown";
import { AccountAllocationWidget } from "../src/widgets/stellar/account-allocation";
import { AccountPricedWidget } from "../src/widgets/stellar/account-priced";
import { AccountValueWidget } from "../src/widgets/stellar/account-value";

const QUOTED = "2026-11-12T23:40:00Z";
const state = (over: Partial<Parameters<typeof accountValuationNote>[0]> = {}) =>
  accountValuationNote({ pricedCount: 3, count: 7, error: undefined, stale: false, cexTimestamp: QUOTED, ...over });

test("a healthy valuation states its coverage and carries no caveat", () => {
  const note = state();
  assert.equal(note.tone, "ok");
  assert.equal(note.text, "USD estimate · 3/7 priced");
  assert.equal(note.mark, undefined);
  assert.match(note.detail!, /12 Nov, 23:40 UTC/);
});

test("assets without a reference price are plain coverage, not a failure", () => {
  const note = state({ pricedCount: 0, count: 2 });
  assert.equal(note.tone, "ok");
  assert.equal(note.text, "USD estimate · 0/2 priced");
});

test("a price read that did not complete with nothing valued is unavailable, not '0 priced'", () => {
  const note = state({ pricedCount: 0, error: "Orion returned 503." });
  assert.equal(note.tone, "failed");
  assert.equal(note.text, "USD prices unavailable");
  assert.doesNotMatch(note.text, /priced/);
  assert.match(note.detail!, /^Orion returned 503\. No balance could be valued\.$/);
});

test("an incomplete read with some balances valued marks the total as partial", () => {
  const note = state({ error: "Orion returned 503." });
  assert.equal(note.tone, "partial");
  assert.equal(note.mark, "Partial");
  assert.equal(note.text, "USD estimate · 3/7 priced");
  assert.match(note.detail!, /lower bound/);
});

test("a total built on an old XLM price says so and gives the price's time", () => {
  const note = state({ stale: true });
  assert.equal(note.tone, "stale");
  assert.equal(note.mark, "Stale");
  assert.equal(note.asOf, "12 Nov, 23:40 UTC");
  assert.match(note.detail!, /from 12 Nov, 23:40 UTC, which is not a current quote/);
});

test("an incomplete read outranks staleness, and retained prices are stale even when all balances are valued", () => {
  assert.equal(state({ stale: true, error: "Orion returned 503.", pricedCount: 0 }).tone, "failed");
  assert.equal(state({ stale: true, error: "Orion returned 503." }).tone, "partial");
  // Every balance is valued, but from the prices that loaded before the read stopped completing.
  const kept = state({ pricedCount: 7, error: "Orion returned 503." });
  assert.equal(kept.tone, "stale");
  assert.equal(kept.mark, "Stale");
  assert.match(kept.detail!, /last prices that loaded/);
});

test("an unknown or malformed price time is left out rather than invented", () => {
  for (const cexTimestamp of [undefined, "", "not a time"]) {
    const note = state({ stale: true, cexTimestamp });
    assert.equal(note.asOf, undefined);
    assert.doesNotMatch(note.detail!, /Invalid|undefined/);
  }
});

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const balances: BalanceEntry[] = [
  { asset_type: "native", balance: "100.0000000" },
  { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: ISSUER, balance: "10.0000000" },
];

// The reads behind the total: two shared ones, and one quote per asset the shared pairs do not price.
const USDC_KEY = `USDC:${ISSUER}`;
const usdcXlm = { base_asset: USDC_KEY, counter_asset: "native", value: "4" };

test("a per-asset quote that could not be read leaves the valuation incomplete", () => {
  assert.equal(assetQuotesIncomplete({ [USDC_KEY]: { failed: true } }, balances, []), true);
  // What an earlier read found is kept, and the read still did not complete.
  assert.equal(assetQuotesIncomplete({ [USDC_KEY]: { failed: true, pair: usdcXlm } as { failed: true } }, balances, []), true);
});

test("a quote read that completed without a price is 'no price', not an incomplete read", () => {
  assert.equal(assetQuotesIncomplete({ [USDC_KEY]: {} }, balances, []), false);
  assert.equal(assetQuotesIncomplete({ [USDC_KEY]: { failed: false } }, balances, []), false);
  assert.equal(assetQuotesIncomplete({}, balances, []), false);
});

test("an unread quote stops mattering once the balance is gone or the shared pairs price it", () => {
  const failed = { [USDC_KEY]: { failed: true } };
  assert.equal(assetQuotesIncomplete(failed, [balances[0]], []), false);
  assert.equal(assetQuotesIncomplete(failed, [], []), false);
  assert.equal(assetQuotesIncomplete(failed, balances, [usdcXlm]), false);
  // Another asset's pair does not price this one.
  assert.equal(assetQuotesIncomplete(failed, balances, [{ base_asset: `EURC:${ISSUER}`, counter_asset: "native", value: "5" }]), true);
});

test("the valuation reports the read that did not complete, shared reads first", () => {
  assert.equal(accountValuationError({ prices: "Orion returned 503.", cex: "CEX is down.", quotesIncomplete: true }), "Orion returned 503.");
  assert.equal(accountValuationError({ prices: undefined, cex: "CEX is down.", quotesIncomplete: true }), "CEX is down.");
  assert.equal(accountValuationError({ prices: null, cex: "", quotesIncomplete: true }), "Some asset prices could not be loaded.");
  assert.equal(accountValuationError({ quotesIncomplete: false }), undefined);
});

test("an unread asset quote marks the total as partial, with the reason in its detail", () => {
  const error = accountValuationError({ quotesIncomplete: assetQuotesIncomplete({ [USDC_KEY]: { failed: true } }, balances, []) });
  const note = accountValuationNote({ pricedCount: 1, count: 2, error, stale: false, cexTimestamp: QUOTED });
  assert.equal(note.tone, "partial");
  assert.equal(note.text, "USD estimate · 1/2 priced");
  assert.equal(note.detail, "Some asset prices could not be loaded. Balances without a price may be missing for that reason, so the total is a lower bound.");
});

// The widgets, with the valuation the hook would hand them.
const valuation = (xlmUsd: number | null, over: Partial<AccountValuation> = {}): AccountValuation => ({
  model: valueAccountBalances(balances, [{ base_asset: "native", counter_asset: `USDC:${ISSUER}`, value: "0.25" }], xlmUsd),
  loading: false, error: undefined, quoteTimestamp: undefined, cexTimestamp: QUOTED, stale: false, ...over,
});
// The widgets use the same tooltip context as the explorer shell.
const render = (component: typeof AccountValueWidget, value: AccountValuation) =>
  renderToStaticMarkup(createElement(TooltipProvider, null, createElement(component, { valuation: value, count: balances.length })));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the Value widget shows the estimate with its coverage when prices loaded", () => {
  const html = text(render(AccountValueWidget, valuation(0.2)));
  assert.match(html, /USD estimate · 2\/2 priced/);
  assert.match(html, /Priced balances/);
  assert.doesNotMatch(html, /Stale|Partial|unavailable/);
});

test("the Value widget says prices are unavailable when the read did not complete", () => {
  const html = text(render(AccountValueWidget, valuation(null, { error: "Orion returned 503." })));
  assert.match(html, /USD prices unavailable/);
  assert.match(html, /Prices not loaded/);
  assert.doesNotMatch(html, /0\/2 priced/);
  assert.doesNotMatch(html, /No priced balance/);
});

test("the Value widget marks a stale total and dates it", () => {
  const html = text(render(AccountValueWidget, valuation(0.2, { stale: true })));
  assert.match(html, /As of 12 Nov, 23:40 UTC/);
  assert.match(html, /Stale USD estimate · 2\/2 priced/);
});

test("allocation and the priced count repeat the same state instead of 'no reference price'", () => {
  const failed = valuation(null, { error: "Orion returned 503." });
  const allocation = text(render(AccountAllocationWidget, failed));
  assert.match(allocation, /Prices unavailable/);
  assert.match(allocation, /Reference prices could not be loaded, so shares are unavailable\./);
  assert.doesNotMatch(allocation, /No balance has a reference price/);
  const priced = text(render(AccountPricedWidget, failed));
  assert.match(priced, /Prices not loaded/);
  assert.doesNotMatch(priced, /without a price/);
  // A stale price is dated on the allocation too.
  assert.match(text(render(AccountAllocationWidget, valuation(0.2, { stale: true }))), /Stale prices · as of 12 Nov, 23:40 UTC/);
  // And a healthy read keeps the ordinary wording.
  assert.match(text(render(AccountAllocationWidget, valuation(0.2))), /By estimated USD value/);
  assert.match(text(render(AccountPricedWidget, valuation(0.2))), /every balance priced/);
});
