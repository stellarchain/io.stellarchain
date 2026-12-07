// What a reader of these widgets is told, rendered. Words kept in a `title`
// or an `aria-label` do not count as shown: only the text between the tags.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Keypair } from "@stellar/stellar-sdk/base";
import { directoryRows, nativeMarketRow } from "../src/components/explorer/asset-market-model";
import { TrendLine } from "../src/components/explorer/market-ui";
import { TooltipProvider } from "../src/components/ui/tooltip";
import type { ClaimantReading, ClaimantState } from "../src/lib/claim-detail";
import { USDC, type PriceDay } from "../src/lib/explorer-discovery";
import { AssetMoversWidget } from "../src/widgets/stellar/asset-movers";
import { AssetXlmPriceWidget } from "../src/widgets/stellar/asset-xlm-price";
import { ClaimPartiesWidget } from "../src/widgets/stellar/claim-parties";
import { RichlistSupplyWidget } from "../src/widgets/stellar/richlist-supply";
import { SearchIssuersWidget } from "../src/widgets/stellar/search-issuers";
import { SearchLabelsWidget } from "../src/widgets/stellar/search-labels";
import { TxBalancesWidget } from "../src/widgets/stellar/tx-balances";
import { TxSourceWidget } from "../src/widgets/stellar/tx-source";

const markup = (node: ReactNode) => renderToStaticMarkup(createElement(TooltipProvider, null, node));
const shown = (node: ReactNode) => markup(node).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const key = (seed: number) => Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(seed)).publicKey();

test("a transaction record without memo_type shows the memo as unavailable, and only memo_type none shows none", () => {
  const source = (memoType?: string, memo?: string) => shown(createElement(TxSourceWidget, { source: key(1), sequence: "42", memo, memoType, feeBump: false }));
  assert.match(source(undefined), /Memo Unavailable/);
  assert.doesNotMatch(source(undefined), /Memo none/);
  assert.match(source("none"), /Memo none/);
  assert.match(source("text", "invoice 7"), /Memo invoice 7 · text/);
});

test("the claimants widget counts only open windows as able to claim", () => {
  const reading = (seed: number, state: ClaimantState): ClaimantReading =>
    ({ destination: key(seed), role: "recipient", state, opensAt: null, closesAt: null, words: "", predicate: null });
  const text = shown(createElement(ClaimPartiesWidget, { readings: [reading(1, "open"), reading(2, "closed"), reading(3, "closed")] }));
  assert.match(text, /1 can claim now · 2 closed/);
  assert.doesNotMatch(text, /3 can claim/);
  assert.match(shown(createElement(ClaimPartiesWidget, { readings: [reading(1, "closed")] })), /0 can claim now · 1 closed/);
  assert.match(shown(createElement(ClaimPartiesWidget, { readings: null })), /Reading the claimants/);
});

test("a failed issuer read shows no count, never zero issuers in total", () => {
  const issuers = (unavailable: boolean) => shown(createElement(SearchIssuersWidget, { code: "USDC", issuers: 0, unavailable, more: false, held: 0, empty: 0, unknown: 0, loading: false }));
  assert.match(issuers(true), /— Issuers unavailable/);
  assert.doesNotMatch(issuers(true), /in total/);
  assert.match(issuers(false), /issuers in total/);
});

test("a label count past the listed page says how many are listed, and an unread Directory shows no count", () => {
  const labels = (props: { total: number; shown: number; unavailable?: boolean }) =>
    shown(createElement(SearchLabelsWidget, { index: 0, verified: 3, loading: false, ...props }));
  assert.match(labels({ total: 57, shown: 20 }), /labels match · first 20 below/);
  assert.match(labels({ total: 20, shown: 20 }), /labels match · listed below/);
  assert.match(labels({ total: 0, shown: 0, unavailable: true }), /— Directory unavailable/);
  assert.doesNotMatch(labels({ total: 0, shown: 0, unavailable: true }), /No label matches/);
});

test("a stale XLM/USD reference is said in the supply estimate's own line", () => {
  const supply = (priceStale: boolean) => shown(createElement(RichlistSupplyWidget, { supplyUnits: BigInt("500000000000000000"), loading: false, price: 0.1171, priceStale }));
  assert.match(supply(true), /at \$0\.1171 per XLM · stale reference/);
  assert.match(supply(false), /at \$0\.1171 per XLM/);
  assert.doesNotMatch(supply(false), /stale/);
});

test("balance changes that could not be derived are not shown as none", () => {
  const underived = shown(createElement(TxBalancesWidget, { state: "unavailable", balances: [] }));
  assert.match(underived, /Incomplete/);
  assert.match(underived, /The changes could not be derived from the metadata or the effects\./);
  assert.doesNotMatch(underived, /None recorded|No account or trustline balance changed/);
  // A derivation that found nothing still says so.
  assert.match(shown(createElement(TxBalancesWidget, { state: "ready", balances: [] })), /None recorded.*No account or trustline balance changed\./);
});

const ISSUER = "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";
const record = (code: string) => ({ asset_code: code, asset_issuer: ISSUER, asset_type: "credit_alphanum4" }) as unknown as Parameters<typeof directoryRows>[0][number];
const priceDay = (date: string, value: string, complete: boolean): PriceDay =>
  ({ timestamp: date + "T00:00:00Z", complete, breakdown: [{ base_asset: "AQUA:" + ISSUER, counter_asset: USDC, value }] });

test("movers name the completed day their changes end on, and say so when only an open day exists", () => {
  const days = [priceDay("2026-12-07", "0.9", false), priceDay("2026-12-06", "0.012", true), ...["05", "04", "03", "02", "01"].map((d) => priceDay("2026-12-" + d, "0.01", true)), priceDay("2026-11-30", "0.01", true), priceDay("2026-11-29", "0.01", true)];
  const rows = directoryRows([record("AQUA")], days, 7);
  const text = shown(createElement(AssetMoversWidget, { rows, period: 7, loading: false }));
  assert.match(text, /7D to 6 Dec · 1 priced/);
  // The row shows the completed day's price, not the open day's 0.9.
  assert.match(text, /0\.01200/);
  assert.doesNotMatch(text, /0\.9000/);
  const open = shown(createElement(AssetMoversWidget, { rows: directoryRows([record("AQUA")], [days[0]], 7), period: 7, loading: false }));
  assert.match(open, /7D to 7 Dec, provisional · 0 priced/);
});

test("the XLM headline names the completed day its price belongs to, and says so when only an open day exists", () => {
  const xlmDay = (date: string, value: string, complete: boolean): PriceDay =>
    ({ timestamp: date + "T00:00:00Z", complete, breakdown: [{ base_asset: "native", counter_asset: USDC, value }] });
  const days = [xlmDay("2026-12-07", "0.9", false), xlmDay("2026-12-06", "0.25", true), ...["05", "04", "03", "02", "01"].map((d) => xlmDay("2026-12-" + d, "0.2", true)), xlmDay("2026-11-30", "0.2", true), xlmDay("2026-11-29", "0.2", true)];
  const widget = (rows: PriceDay[]) => shown(createElement(AssetXlmPriceWidget, { native: nativeMarketRow(rows, 7), period: 7, onPeriod: () => {}, loading: false }));
  const text = widget(days);
  // The completed day's 0.25, with its day; the open day's 0.9 is not the headline.
  assert.match(text, /over 7 days · to 6 Dec/);
  assert.doesNotMatch(text, /provisional/);
  assert.match(widget([days[0]]), /Comparison unavailable · to 7 Dec, provisional/);
  assert.doesNotMatch(widget([]), / to \d/);
});

test("an incomplete 7-day window with too few points is not described as days without trades", () => {
  const cell = (complete: boolean) => markup(createElement(TrendLine, { trend: { points: [null, null, null, null, null, null, 0.12], complete }, label: "USDC / XLM last 7 days" }));
  assert.match(cell(false), /title="7-day history is incomplete"/);
  assert.doesNotMatch(cell(false), /trades/);
  assert.match(cell(true), /title="Fewer than two days with classic trades"/);
});
