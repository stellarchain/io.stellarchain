import type { BalanceEntry } from "./entity-breakdown";
import { parseStellarAmount, STROOPS_PER_UNIT } from "./stellar-amount";
import { quoteInUsdc, type MarketPair } from "./explorer-discovery";
import { quoteInUsd } from "./cex-prices";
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
