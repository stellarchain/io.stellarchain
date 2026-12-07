import assert from "node:assert/strict";
import test from "node:test";
import {
  XLM_LEG, XLM_UNIT, amountText, bookMidpoint, convertAmount, decimalRatio, formatRatio, parseConverterAmount,
  pairLabels, parseConverterUnit, plainAmount, ratio, rateText, referenceLeg, sameUnit, splitEmphasis, stellarAtomicAmount, unitCode,
  unitIssuer, unitParam,
  type ConverterUnit, type Leg,
} from "../src/lib/converter";
import { candlePath, cexCandleRequest } from "../src/lib/cex-prices";

const USDC = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const BTC_ANCHOR = "BTC:GC33QUM35DONISNWLDPALVMIKGPT3MNDU3NJVNKR7K4NG3RWTKKBUQZA";
const one = (value: string) => decimalRatio(value)!;
const usd: ConverterUnit = { kind: "reference", code: "USD" };
const btc: ConverterUnit = { kind: "reference", code: "BTC" };
const asset = (id: string): ConverterUnit => ({ kind: "asset", id });
const leg = (xlm: string): Leg => ({ xlm: one(xlm), sources: [] });

test("link units name XLM, a quoted currency or an issuer-qualified asset, nothing looser", () => {
  assert.deepEqual(parseConverterUnit("XLM"), XLM_UNIT);
  assert.deepEqual(parseConverterUnit("native"), XLM_UNIT);
  assert.deepEqual(parseConverterUnit("EUR"), { kind: "reference", code: "EUR" });
  assert.deepEqual(parseConverterUnit(USDC), asset(USDC));
  // Bitcoin the currency and the Stellar anchor asset are different units.
  assert.equal(sameUnit(parseConverterUnit("BTC")!, parseConverterUnit(BTC_ANCHOR)!), false);
  for (const value of [null, "", "usd", "JPY", "USDC", "USDC:GABC", `${USDC}:extra`, "X".repeat(71)]) {
    assert.equal(parseConverterUnit(value), null, String(value));
  }
});

test("a unit writes back to the link it was read from and shows its code", () => {
  for (const value of ["XLM", "GBP", "BTC", USDC]) assert.equal(unitParam(parseConverterUnit(value)!), value);
  assert.equal(unitCode(asset(USDC)), "USDC");
  assert.equal(unitCode(XLM_UNIT), "XLM");
  assert.equal(unitCode(btc), "BTC");
});

// A code is not an asset: the issuer completes the identity wherever a unit is offered or shown.
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const OTHER_ISSUER = "GC33QUM35DONISNWLDPALVMIKGPT3MNDU3NJVNKR7K4NG3RWTKKBUQZA";

test("an issued unit carries its whole issuer; XLM and quoted currencies have none", () => {
  assert.equal(unitIssuer(asset(USDC)), ISSUER);
  assert.equal(unitIssuer(asset(BTC_ANCHOR)), OTHER_ISSUER);
  // A twelve-character code still yields the issuer, not part of the code.
  assert.equal(unitIssuer(asset(`ABCDEFGHIJKL:${ISSUER}`)), ISSUER);
  assert.equal(unitIssuer(XLM_UNIT), undefined);
  assert.equal(unitIssuer(asset("native")), undefined);
  assert.equal(unitIssuer(usd), undefined);
  assert.equal(unitIssuer(btc), undefined);
});

test("two units with one code are told apart by issuer, and distinct codes stay bare", () => {
  // The common case keeps the plain codes every title and accessible name already uses.
  assert.deepEqual(pairLabels(XLM_UNIT, asset(USDC)), ["XLM", "USDC"]);
  assert.deepEqual(pairLabels(asset(USDC), usd), ["USDC", "USD"]);
  // Two issuers of one code: each side names its issuer, so "1 USDC = 0.98 USDC" cannot be printed.
  const fake = asset(`USDC:${OTHER_ISSUER}`);
  assert.deepEqual(pairLabels(asset(USDC), fake), ["USDC (GA5Z…KZVN)", "USDC (GC33…UQZA)"]);
  assert.notEqual(...pairLabels(asset(USDC), fake));
  // Bitcoin the currency against the BTC anchor: only the asset has an issuer to show.
  assert.deepEqual(pairLabels(btc, asset(BTC_ANCHOR)), ["BTC", "BTC (GC33…UQZA)"]);
  // The same unit on both sides is one asset; its issuer is still printed, never dropped.
  assert.deepEqual(pairLabels(asset(USDC), asset(USDC)), ["USDC (GA5Z…KZVN)", "USDC (GA5Z…KZVN)"]);
  assert.deepEqual(pairLabels(XLM_UNIT, XLM_UNIT), ["XLM", "XLM"]);
});

test("amounts accept separators and a bare point, and refuse signs, exponents and excess digits", () => {
  assert.deepEqual(parseConverterAmount(" 1,000.50 "), ratio(BigInt(2001), BigInt(2)));
  assert.deepEqual(parseConverterAmount(".5"), ratio(BigInt(1), BigInt(2)));
  assert.deepEqual(parseConverterAmount("5."), ratio(BigInt(5), BigInt(1)));
  assert.deepEqual(parseConverterAmount("0"), ratio(BigInt(0), BigInt(1)));
  assert.deepEqual(parseConverterAmount("0.000000000000000001"), ratio(BigInt(1), BigInt(10) ** BigInt(18)));
  for (const value of ["", " ", ".", "-1", "+1", "1e5", "abc", "1.2.3", "1..", "1".repeat(21), "1." + "1".repeat(19)]) {
    assert.equal(parseConverterAmount(value), null, value);
  }
});

test("the link keeps the plain amount, and the order book fill takes it in stroops", () => {
  assert.equal(plainAmount(" 1,000.50 "), "1000.50");
  assert.equal(plainAmount(".5"), "0.5");
  assert.equal(plainAmount("5."), "5");
  assert.equal(stellarAtomicAmount("1,000.5"), BigInt(10_005_000_000));
  assert.equal(stellarAtomicAmount(".5"), BigInt(5_000_000));
  assert.equal(stellarAtomicAmount("0.0000001"), BigInt(1));
  // Zero fills nothing, and an eighth decimal place is finer than a stroop.
  assert.equal(stellarAtomicAmount("0"), null);
  assert.equal(stellarAtomicAmount("0.00000001"), null);
  assert.equal(stellarAtomicAmount("abc"), null);
});

test("decimals parse exactly, including the exponent form JSON numbers print in", () => {
  assert.deepEqual(decimalRatio("0.1238554"), ratio(BigInt(1238554), BigInt(10_000_000)));
  assert.deepEqual(decimalRatio("2.4e-7"), ratio(BigInt(24), BigInt(100_000_000)));
  assert.deepEqual(decimalRatio("1e3"), ratio(BigInt(1000), BigInt(1)));
  assert.equal(decimalRatio("-1"), null);
  assert.equal(decimalRatio("1e999"), null);
});

test("rounding is half up at the requested place", () => {
  const third = ratio(BigInt(1), BigInt(3));
  assert.equal(formatRatio(third, 2), "0.33");
  assert.equal(formatRatio(ratio(BigInt(2), BigInt(3)), 2), "0.67");
  assert.equal(formatRatio(one("0.125"), 2), "0.13");
  assert.equal(formatRatio(one("0.124999"), 2), "0.12");
  assert.equal(formatRatio(one("7.5"), 0), "8");
  assert.equal(formatRatio(one("0"), 3), "0.000");
});

test("amounts show their unit's precision, and small values keep four significant digits", () => {
  assert.equal(amountText(one("1237.975"), usd), "1,237.98");
  assert.equal(amountText(one("0.0023639"), usd), "0.002364");
  assert.equal(amountText(one("0.00207473"), btc), "0.00207473");
  assert.equal(amountText(one("3086.82415514"), asset(USDC)), "3,086.8241551");
  assert.equal(amountText(one("1000"), XLM_UNIT), "1,000.00");
  assert.equal(amountText(one("0.00000001234"), XLM_UNIT), "0.00000001234");
});

test("rates show seven significant digits and the result emphasises whole units and cents", () => {
  assert.equal(rateText(one("8.07770494")), "8.077705");
  assert.equal(rateText(one("0.1238554")), "0.1238554");
  assert.equal(rateText(one("0.0000024")), "0.0000024");
  assert.equal(rateText(one("80777.0494")), "80,777.05");
  assert.deepEqual(splitEmphasis("3,086.8241551"), ["3,086.82", "41551"]);
  assert.deepEqual(splitEmphasis("123.80"), ["123.80", ""]);
  assert.deepEqual(splitEmphasis("0.002364"), ["0.002364", ""]);
});

test("a currency leg inverts Orion's XLM quote exactly and refuses an unusable price", () => {
  const dollar = referenceLeg("USD", 0.125, "2026-12-01T23:35:00Z", false)!;
  assert.deepEqual(dollar.xlm, ratio(BigInt(8), BigInt(1)));
  assert.deepEqual(dollar.sources, [{ kind: "cex", quote: "USD", at: "2026-12-01T23:35:00Z", stale: false }]);
  assert.deepEqual(referenceLeg("BTC", 2.5e-7, "2026-12-01T23:35:00Z", true)!.xlm, ratio(BigInt(4_000_000), BigInt(1)));
  for (const price of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(referenceLeg("EUR", price, "2026-12-01T23:35:00Z", false), null);
});

test("the order book's mid-market rate is the exact midpoint of its best bid and ask", () => {
  const level = (n: string, d: string) => ({ price: "0", amount: "1", price_r: { n, d } });
  const quote = bookMidpoint({ bids: [level("1237099", "10000000")], asks: [level("619277", "5000000")] })!;
  // (0.1237099 + 0.1238554) / 2
  assert.deepEqual(quote.mid, ratio(BigInt(2475653), BigInt(20_000_000)));
  assert.ok(Math.abs(quote.spread - 0.001175) < 0.000001, String(quote.spread));
  assert.equal(bookMidpoint({ bids: [], asks: [level("1", "1")] }), null);
  assert.equal(bookMidpoint({ bids: [level("1", "1")], asks: [] }), null);
  assert.equal(bookMidpoint({ bids: [level("2", "1")], asks: [level("1", "1")] }), null, "a crossed book has no mid");
});

test("conversions cross two legs through XLM without leaving exact arithmetic", () => {
  const dollar = leg("8"), euro = leg("10"), aqua = leg("0.001");
  assert.deepEqual(convertAmount(one("1000"), XLM_LEG, dollar), ratio(BigInt(125), BigInt(1)));
  assert.deepEqual(convertAmount(one("125"), dollar, XLM_LEG), ratio(BigInt(1000), BigInt(1)));
  assert.deepEqual(convertAmount(one("100000"), aqua, euro), ratio(BigInt(10), BigInt(1)));
  assert.deepEqual(convertAmount(one("1"), dollar, euro), ratio(BigInt(4), BigInt(5)));
  const fine = one("0.000000000000000001");
  assert.deepEqual(convertAmount(fine, XLM_LEG, leg("3")), ratio(BigInt(1), BigInt(3) * BigInt(10) ** BigInt(18)));
  assert.equal(convertAmount(one("1"), XLM_LEG, null), null);
  assert.equal(convertAmount(one("1"), undefined, dollar), null);
});

test("daily XLM candles in every quoted currency are admitted for the converter's history", () => {
  const origin = "https://pubnet.stellarchain.io", now = Date.parse("2026-12-01T12:00:00Z");
  for (const quote of ["USD", "EUR", "GBP", "BTC"] as const) {
    assert.deepEqual(cexCandleRequest(new URL(candlePath("1d", quote, "30", now), origin)), { interval: "1d", quote });
  }
  const euro = candlePath("1d", "EUR", "30", now);
  assert.equal(cexCandleRequest(new URL(euro.replace("quote=EUR", "quote=JPY"), origin)), null);
  assert.equal(cexCandleRequest(new URL(euro.replace("order=desc", "order=asc"), origin)), null);
  assert.equal(cexCandleRequest(new URL(euro.replace("limit=5000", "limit=4999"), origin)), null);
  assert.equal(cexCandleRequest(new URL(euro + "&extra=1", origin)), null);
});
