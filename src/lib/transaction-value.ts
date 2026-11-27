import { assetKey, type Collection } from "./explorer-discovery";
import { formatValueUnits } from "./account-value-history";
export function formatTransactionUsdValue(value: bigint | null): string {
  if (value === null) return "Unavailable";
  if (value === BigInt(0) || value >= BigInt("10000000000000000"))
    return "$" + formatValueUnits(value);
  const fraction = value.toString().padStart(18, "0");
  const first = fraction.search(/[1-9]/);
  if (first >= 12) return "<$0.000000000001";
  const digits = Math.min(12, Math.max(6, first + 4));
  const divisor = BigInt(10) ** BigInt(18 - digits);
  const rounded = (value + divisor / BigInt(2)) / divisor;
  const text = rounded.toString().padStart(digits + 1, "0");
  return (
    "$" +
    (text.slice(0, -digits) + "." + text.slice(-digits)).replace(/0+$/, "")
  );
}
const STEP = 900000;
export function transactionCandlePath(createdAt: string) {
  const at = Date.parse(createdAt);
  if (!Number.isFinite(at)) return null;
  const day = new Date(at).toISOString().slice(0, 10);
  return (
    "/prices/cex/candles?" +
    new URLSearchParams({
      interval: "15m",
      quote: "USD",
      from: day,
      to: day,
      order: "asc",
      limit: "100",
    })
  );
}
export function transactionDexPath(asset: string, at: number) {
  const key = assetKey(asset);
  if (key === "native" || !Number.isFinite(at)) return null;
  const [code, issuer] = key.split(":");
  if (!code || code.length > 12 || !/^G[A-Z2-7]{55}$/.test(issuer ?? ""))
    return null;
  const start = Math.floor(at / 86400000) * 86400000;
  return (
    "/trade_aggregations?" +
    new URLSearchParams({
      base_asset_type:
        code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
      base_asset_code: code,
      base_asset_issuer: issuer,
      counter_asset_type: "native",
      start_time: String(start - STEP),
      end_time: String(start + 86400000),
      resolution: String(STEP),
      order: "asc",
      limit: "100",
    })
  );
}
/** A completed observed DEX period, at most 30 minutes old. No carry across gaps. */
export function transactionDexReference(
  raw: Collection<{ timestamp: string; avg: string }>,
  at: number,
) {
  const records = raw?._embedded?.records;
  if (!Array.isArray(records)) return null;
  const record = records
    .filter(
      (r) =>
        /^\d+$/.test(r.timestamp) &&
        Number(r.timestamp) + STEP <= at &&
        Number(r.timestamp) + STEP > at - 2 * STEP &&
        Number.isFinite(Number(r.avg)) &&
        Number(r.avg) > 0,
    )
    .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))[0];
  return record
    ? { price: Number(record.avg), timestamp: Number(record.timestamp) }
    : null;
}
