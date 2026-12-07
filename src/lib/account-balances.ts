import type { BalanceEntry } from "./entity-breakdown";
import { parseStellarAmount, STROOPS_PER_UNIT } from "./stellar-amount";
import { quoteInUsdc, type MarketPair } from "./explorer-discovery";
import { quoteInUsd, quoteInXlm } from "./cex-prices";
import { IS_MAINNET } from "./orion-origin.mjs";
const VALUE_SCALE = BigInt("10") ** BigInt("18");
function quoteUnits(price: number) {
  const [coefficient, exponent = "0"] = String(price).split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = BigInt(whole + fraction);
  const shift = 18 + Number(exponent) - fraction.length;
  return shift >= 0 ? digits * BigInt("10") ** BigInt(shift) : digits / BigInt("10") ** BigInt(-shift);
}
export function valueAccountBalances(balances: BalanceEntry[], pairs: MarketPair[], xlmUsd?: number | null) {
  const rows = balances.map((balance) => {
    const identity = accountBalanceIdentity(balance);
    const rawPrice = !IS_MAINNET || balance.liquidity_pool_id ? null : xlmUsd === undefined ? quoteInUsdc(identity.key === "XLM" ? "native" : identity.key, pairs) : quoteInUsd(identity.key, pairs, xlmUsd);
    const price = rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
    const amount = parseStellarAmount(balance.balance);
    const valueUnits = price !== null && amount !== null && amount >= BigInt("0") ? amount * quoteUnits(price) / STROOPS_PER_UNIT : null;
    return { ...identity, balance, price, valueUnits, basisPoints: null as number | null };
  });
  const totalUnits = rows.reduce((sum, row) => sum + (row.valueUnits ?? BigInt("0")), BigInt("0"));
  if (totalUnits > BigInt("0")) {
    let assigned = 0;
    const ranked = rows.filter((row) => row.valueUnits !== null).map((row) => {
      row.basisPoints = Number(row.valueUnits! * BigInt("10000") / totalUnits);
      assigned += row.basisPoints;
      return { row, remainder: row.valueUnits! * BigInt("10000") % totalUnits };
    }).sort((a, b) => a.remainder > b.remainder ? -1 : a.remainder < b.remainder ? 1 : a.row.key.localeCompare(b.row.key));
    for (let i = 0; i < 10000 - assigned; i++) {
      const row = ranked[i].row;
      row.basisPoints = (row.basisPoints ?? 0) + 1;
    }
  }
  rows.sort((a, b) => a.valueUnits !== null && b.valueUnits !== null
    ? a.valueUnits > b.valueUnits ? -1 : a.valueUnits < b.valueUnits ? 1 : a.key.localeCompare(b.key)
    : a.valueUnits !== null ? -1 : b.valueUnits !== null ? 1 : a.key.localeCompare(b.key));
  return { rows, totalUnits, pricedCount: rows.filter((row) => row.price !== null).length };
}
/**
 * Whether a per-asset price the valuation still needs was not read: the last
 * read of its quote did not complete, the balance is still held, and the shared
 * pairs do not price it. Such a balance is "price not loaded", never "no price".
 */
export function assetQuotesIncomplete(
  quotes: Readonly<Record<string, { failed?: boolean }>>,
  balances: readonly BalanceEntry[],
  known: MarketPair[],
): boolean {
  const held = new Set(balances.map((balance) => accountBalanceIdentity(balance).key));
  return Object.entries(quotes).some(([key, quote]) => !!quote.failed && held.has(key) && quoteInXlm(key, known) === null);
}

/** The message of the valuation read that did not complete: the two shared reads first, then the per-asset quotes. */
export function accountValuationError(reads: { prices?: string | null; cex?: string | null; quotesIncomplete: boolean }): string | undefined {
  return reads.prices || reads.cex || (reads.quotesIncomplete ? "Some asset prices could not be loaded." : undefined);
}

export interface ValuationNote {
  /**
   * `failed`: no balance could be valued. `partial`: a price read that did not
   * complete may be why some balances have no price. `stale`: the total rests
   * on prices that are not current.
   */
  tone: "ok" | "stale" | "partial" | "failed";
  /** The word that leads the line when the total needs a caveat. */
  mark?: "Stale" | "Partial";
  text: string;
  /** What the line rests on, for its title. */
  detail?: string;
  /** When the XLM/USD price behind the total was quoted. */
  asOf?: string;
}
const utcMinute = (timestamp: string | undefined) => {
  const at = timestamp ? new Date(timestamp) : null;
  return at && !Number.isNaN(at.getTime())
    ? at.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
    : undefined;
};
/**
 * The line under an account's USD total. A price read that did not complete,
 * whether it failed or is paused by a rate limit, is not "no price": with
 * nothing valued the estimate is unavailable, with some balances valued the
 * total is a marked lower bound, and a total built on old prices says so and
 * carries the XLM price's time. An incomplete read outranks staleness.
 */
export function accountValuationNote(state: {
  pricedCount: number;
  count: number;
  /** The message of a price read that did not complete. */
  error?: string | null;
  /** The XLM/USD quote is old, dated ahead of this clock, or kept after a refresh that did not complete. */
  stale: boolean;
  /** When Orion's CEX quoted XLM/USD. */
  cexTimestamp?: string;
}): ValuationNote {
  const coverage = `${state.pricedCount}/${state.count} priced`;
  const asOf = utcMinute(state.cexTimestamp);
  if (state.error && state.pricedCount === 0)
    return { tone: "failed", text: "USD prices unavailable", detail: `${state.error} No balance could be valued.` };
  if (state.error && state.pricedCount < state.count)
    return {
      tone: "partial", mark: "Partial", text: `USD estimate · ${coverage}`,
      detail: `${state.error} Balances without a price may be missing for that reason, so the total is a lower bound.`,
    };
  if (state.error)
    return { tone: "stale", mark: "Stale", text: `USD estimate · ${coverage}`, asOf, detail: `${state.error} The total uses the last prices that loaded.` };
  if (state.stale)
    return {
      tone: "stale", mark: "Stale", text: `USD estimate · ${coverage}`, asOf,
      detail: `XLM/USD is Orion's CEX price${asOf ? ` from ${asOf}` : ""}, which is not a current quote.`,
    };
  return { tone: "ok", text: `USD estimate · ${coverage}`, detail: asOf ? `XLM/USD is Orion's CEX price from ${asOf}.` : undefined };
}
export function formatReferenceValue(value: bigint | null): string {
  if (value === null) return "—";
  if (value > BigInt("0") && value < VALUE_SCALE / BigInt("100")) return "<0.01";
  const cents = (value + VALUE_SCALE / BigInt("200")) / (VALUE_SCALE / BigInt("100"));
  return (cents / BigInt("100")).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + (cents % BigInt("100")).toString().padStart(2, "0");
}

export function formatAccountBalance(value?: string | null): string {
  if (value == null || !/^-?\d+(\.\d+)?$/.test(value)) return "—";
  const [whole, fraction = ""] = value.split(".");
  const tail = fraction.replace(/0+$/, "");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (tail ? "." + tail : "");
}

export function accountBalanceIdentity(balance: BalanceEntry) {
  if (balance.asset_type === "native")
    return { key: "XLM", name: "XLM", description: "Stellar native asset", href: "/assets/XLM" };
  if (balance.asset_code && balance.asset_issuer) {
    const key = `${balance.asset_code}:${balance.asset_issuer}`;
    return { key, name: balance.asset_code, description: balance.asset_issuer, href: `/assets/${encodeURIComponent(key)}` };
  }
  if (balance.liquidity_pool_id)
    return { key: balance.liquidity_pool_id, name: "Pool shares", description: balance.liquidity_pool_id, href: `/liquidity-pools/${balance.liquidity_pool_id}` };
  return { key: balance.asset_type, name: "Asset balance", description: balance.asset_type, href: undefined };
}
