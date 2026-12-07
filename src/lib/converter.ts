import { assetCode, shortIssuer } from "./explorer-discovery";
import type { MarketOrderBook } from "./market-detail";
import { parseUnsignedStellarAmount } from "./stellar-amount";
import { parseIssuedAssetId } from "./stellar-model";

/**
 * The converter's model. Every unit is priced in XLM, the network's hub: a
 * reference currency through Orion's CEX quote for XLM, an issued asset
 * through the Stellar DEX. A conversion is the ratio of two such legs, kept as
 * an exact fraction until it is rounded for display.
 */

/** Currencies Orion quotes XLM in. BTC here is Bitcoin itself, not a Stellar anchor asset. */
export const REFERENCE_CURRENCIES = ["USD", "EUR", "GBP", "BTC"] as const;
export type ReferenceCurrency = (typeof REFERENCE_CURRENCIES)[number];
export const REFERENCE_NAMES: Record<ReferenceCurrency, string> = {
  USD: "US Dollar", EUR: "Euro", GBP: "British Pound", BTC: "Bitcoin",
};

export type ConverterUnit =
  | { kind: "reference"; code: ReferenceCurrency }
  | { kind: "asset"; id: string };

export const XLM_UNIT: ConverterUnit = { kind: "asset", id: "native" };

const isReference = (value: string): value is ReferenceCurrency =>
  (REFERENCE_CURRENCIES as readonly string[]).includes(value);

/** `XLM`, a reference currency code, or an issuer-qualified `CODE:ISSUER`. */
export function parseConverterUnit(value: string | null | undefined): ConverterUnit | null {
  if (!value || value.length > 70) return null;
  if (isReference(value)) return { kind: "reference", code: value };
  if (value === "XLM" || value === "native") return XLM_UNIT;
  return parseIssuedAssetId(value) ? { kind: "asset", id: value } : null;
}

export const unitParam = (unit: ConverterUnit) =>
  unit.kind === "reference" ? unit.code : unit.id === "native" ? "XLM" : unit.id;
export const unitCode = (unit: ConverterUnit) =>
  unit.kind === "reference" ? unit.code : assetCode(unit.id);
export const sameUnit = (a: ConverterUnit, b: ConverterUnit) => unitParam(a) === unitParam(b);

/** The issuer that completes an issued asset's identity. XLM and quoted currencies have none. */
export function unitIssuer(unit: ConverterUnit): string | undefined {
  if (unit.kind !== "asset" || unit.id === "native") return undefined;
  return unit.id.slice(unit.id.indexOf(":") + 1);
}

/**
 * How two units are named beside amounts. A code names a unit only while the
 * other one has a different code: units that share a code are told apart by
 * the issuer of each issued one.
 */
export function pairLabels(a: ConverterUnit, b: ConverterUnit): [string, string] {
  const clash = unitCode(a) === unitCode(b);
  const label = (unit: ConverterUnit) => {
    const issuer = unitIssuer(unit);
    return clash && issuer ? `${unitCode(unit)} (${shortIssuer(issuer)})` : unitCode(unit);
  };
  return [label(a), label(b)];
}

/** An exact non-negative fraction. */
export interface Ratio { n: bigint; d: bigint }
const ZERO = BigInt(0), ONE = BigInt(1), TWO = BigInt(2), TEN = BigInt(10);

function gcd(a: bigint, b: bigint): bigint {
  while (b > ZERO) [a, b] = [b, a % b];
  return a;
}
export function ratio(n: bigint, d: bigint): Ratio {
  if (d <= ZERO || n < ZERO) throw Error("A ratio needs a positive denominator.");
  const g = gcd(n, d) || ONE;
  return { n: n / g, d: d / g };
}
export const multiply = (a: Ratio, b: Ratio) => ratio(a.n * b.n, a.d * b.d);
export function divide(a: Ratio, b: Ratio): Ratio | null {
  return b.n === ZERO ? null : ratio(a.n * b.d, a.d * b.n);
}
const compare = (a: Ratio, b: Ratio) => a.n * b.d - b.n * a.d;

/** A plain or exponent decimal, as JSON numbers print: `0.1238`, `2.4e-7`. */
export function decimalRatio(text: string): Ratio | null {
  const match = /^(\d{1,40})(?:\.(\d{1,40}))?(?:e([+-]?\d{1,3}))?$/i.exec(text);
  if (!match) return null;
  const [, whole, fraction = "", exponent = "0"] = match;
  const shift = Number(exponent) - fraction.length;
  if (Math.abs(shift) > 80) return null;
  const digits = BigInt(whole + fraction);
  return shift >= 0 ? ratio(digits * TEN ** BigInt(shift), ONE) : ratio(digits, TEN ** BigInt(-shift));
}

/** The reader's text as a plain decimal: separators dropped, a bare point completed. */
export function plainAmount(text: string): string {
  return text.trim().replace(/[\s,_]/g, "").replace(/^\.(?=\d)/, "0.").replace(/(\d)\.$/, "$1");
}

/** The reader's amount: digits with optional thousands separators and one point. */
export function parseConverterAmount(text: string): Ratio | null {
  const value = plainAmount(text);
  return /^\d{1,20}(?:\.\d{1,18})?$/.test(value) ? decimalRatio(value) : null;
}

/** The amount in stroops, when it is positive and fits Stellar's seven decimal places. */
export function stellarAtomicAmount(text: string): bigint | null {
  const units = parseUnsignedStellarAmount(plainAmount(text));
  return units !== null && units > ZERO ? units : null;
}

/** Round half up to `decimals` places, as a plain decimal string. */
export function formatRatio(value: Ratio, decimals: number): string {
  const scale = TEN ** BigInt(decimals);
  const scaled = (value.n * scale * TWO + value.d) / (value.d * TWO);
  const digits = scaled.toString().padStart(decimals + 1, "0");
  return decimals ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}` : digits;
}

/** Places that show `significant` digits: after the leading zeros below one, fewer above. */
function significantDecimals(value: Ratio, significant: number, min: number, max: number) {
  if (value.n === ZERO) return min;
  const whole = value.n / value.d;
  if (whole > ZERO) return Math.min(max, Math.max(min, significant - whole.toString().length));
  let zeros = 0;
  while (value.n * TEN ** BigInt(zeros + 1) < value.d && zeros < max) zeros++;
  return Math.min(max, Math.max(min, zeros + significant));
}

const trimZeros = (text: string, min: number) => {
  const [whole, fraction] = text.split(".");
  if (fraction === undefined) return text;
  let end = fraction.length;
  while (end > min && fraction[end - 1] === "0") end--;
  return end ? `${whole}.${fraction.slice(0, end)}` : whole;
};

export const groupDigits = (text: string) => {
  const [whole, fraction] = text.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
};

/**
 * An amount in its unit's usual precision: cents for fiat, eight places for
 * Bitcoin, Stellar's seven for an asset. Below one, at least four significant
 * digits show, so a small value never rounds to zero.
 */
export function amountText(value: Ratio, unit: ConverterUnit): string {
  const fiat = unit.kind === "reference" && unit.code !== "BTC";
  const max = fiat ? 2 : unit.kind === "reference" ? 8 : 7;
  const decimals = compare(value, ratio(ONE, ONE)) >= 0 ? max : Math.max(max, significantDecimals(value, 4, 2, 18));
  return groupDigits(trimZeros(formatRatio(value, decimals), 2));
}

/** A rate to seven significant digits: `0.1238554`, `8.073989`. */
export function rateText(value: Ratio): string {
  return groupDigits(trimZeros(formatRatio(value, significantDecimals(value, 7, 2, 18)), 2));
}

/** The part a reader reads first, and the finer digits after cents. */
export function splitEmphasis(text: string): [string, string] {
  const point = text.indexOf(".");
  if (point < 0 || text.startsWith("0.")) return [text, ""];
  return [text.slice(0, point + 3), text.slice(point + 3)];
}

export type RateSource =
  | { kind: "cex"; quote: ReferenceCurrency; at: string; stale: boolean }
  | { kind: "book"; base: string; counter: string; spread: number; at: number }
  | { kind: "trades"; base: string; counter: string; day: number };

/** What one unit is worth in XLM, and the observations it rests on. */
export interface Leg { xlm: Ratio; sources: RateSource[] }

export const XLM_LEG: Leg = { xlm: ratio(ONE, ONE), sources: [] };

/** XLM per unit of a reference currency, from Orion's spot quote of XLM in it. */
export function referenceLeg(code: ReferenceCurrency, price: number, at: string, stale: boolean): Leg | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  const quote = decimalRatio(String(price));
  const xlm = quote && divide(ratio(ONE, ONE), quote);
  return xlm ? { xlm, sources: [{ kind: "cex", quote: code, at, stale }] } : null;
}

/**
 * The midpoint of the best bid and ask, in counter per base: the order book's
 * mid-market rate. A one-sided or crossed book has none.
 */
export function bookMidpoint(book: Pick<MarketOrderBook, "bids" | "asks">): { mid: Ratio; spread: number } | null {
  const bid = book.bids[0]?.price_r, ask = book.asks[0]?.price_r;
  if (!bid || !ask) return null;
  const b = ratio(BigInt(bid.n), BigInt(bid.d)), a = ratio(BigInt(ask.n), BigInt(ask.d));
  if (compare(b, a) > 0) return null;
  const sum = ratio(b.n * a.d + a.n * b.d, b.d * a.d);
  const mid = ratio(sum.n, sum.d * TWO);
  // Spread as a share of the mid, for display only.
  const gap = ratio(a.n * b.d - b.n * a.d, a.d * b.d);
  const share = divide(gap, mid)!;
  return { mid, spread: Number(share.n * BigInt(1_000_000) / share.d) / 1_000_000 };
}

/** Units of `to` for `amount` of `from`; null while either leg is unknown. */
export function convertAmount(amount: Ratio, from: Leg | null | undefined, to: Leg | null | undefined): Ratio | null {
  return from && to ? divide(multiply(amount, from.xlm), to.xlm) : null;
}

/** Amounts in a quick conversion table, as a currency site lists them. */
export const QUICK_AMOUNTS = ["1", "5", "10", "25", "50", "100", "500", "1000", "5000", "10000"] as const;
