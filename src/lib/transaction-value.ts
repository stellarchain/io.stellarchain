import { formatValueUnits } from "./account-value-history";
import { parseCexCandlePage } from "./cex-prices";
import type { FiatCurrency } from "./fiat-currency";
import { IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { parseIssuedAssetId } from "./stellar-model";
import { parseBoundedAggregationPage } from "./trade-aggregation-evidence";
import { UTC_DAY_MS } from "./utc-day";
const FIAT_SYMBOL = { USD: "$", EUR: "€", GBP: "£" } satisfies Record<FiatCurrency, string>;

export function formatTransactionFiatValue(value: bigint | null, currency: FiatCurrency): string {
  if (value === null) return "Unavailable";
  const symbol = FIAT_SYMBOL[currency];
  if (value === BigInt(0) || value >= BigInt("10000000000000000"))
    return symbol + formatValueUnits(value);
  const fraction = value.toString().padStart(18, "0");
  const first = fraction.search(/[1-9]/);
  if (first >= 12) return `<${symbol}0.000000000001`;
  const digits = Math.min(12, Math.max(6, first + 4));
  const divisor = BigInt(10) ** BigInt(18 - digits);
  const rounded = (value + divisor / BigInt(2)) / divisor;
  const text = rounded.toString().padStart(digits + 1, "0");
  return (
    symbol +
    (text.slice(0, -digits) + "." + text.slice(-digits)).replace(/0+$/, "")
  );
}

export function formatTransactionUsdValue(value: bigint | null): string {
  return formatTransactionFiatValue(value, "USD");
}

const STEP = 900_000;
const DEX_LOOKBACK_MS = 2 * STEP;
export function transactionCandlePath(createdAt: string, currency: FiatCurrency = "USD") {
  if (!IS_MAINNET) return null;
  const at = Date.parse(createdAt);
  if (!Number.isFinite(at)) return null;
  const day = new Date(at).toISOString().slice(0, 10);
  return (
    "/prices/cex/candles?" +
    new URLSearchParams({
      interval: "15m",
      quote: currency,
      from: day,
      to: day,
      order: "asc",
      limit: "100",
    })
  );
}

export function parseTransactionCandleHistory(value: unknown, createdAt: string, currency: FiatCurrency = "USD") {
  const path = transactionCandlePath(createdAt, currency);
  if (!path) throw Error("Invalid transaction candle history date.");
  return parseCexCandlePage(value, new URL(path, ORION_ORIGIN), "15m", currency);
}

export function transactionDexPath(asset: string, at: number) {
  if (!Number.isSafeInteger(Math.trunc(at))) return null;
  const issued = parseIssuedAssetId(asset);
  if (!issued) return null;
  const { code, issuer } = issued;
  const start = Math.floor(at / UTC_DAY_MS) * UTC_DAY_MS;
  if (start < DEX_LOOKBACK_MS || !Number.isSafeInteger(start + UTC_DAY_MS)) return null;
  return (
    "/trade_aggregations?" +
    new URLSearchParams({
      base_asset_type:
        code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
      base_asset_code: code,
      base_asset_issuer: issuer,
      counter_asset_type: "native",
      start_time: String(start - DEX_LOOKBACK_MS),
      end_time: String(start + UTC_DAY_MS),
      resolution: String(STEP),
      order: "asc",
      limit: "100",
    })
  );
}
/** Bind relay admission to exactly the issued-asset window used by this tooltip. */
export function isTransactionDexRequest(url: URL) {
  if (url.pathname !== "/trade_aggregations") return false;
  const params = new URLSearchParams(url.search);
  const asset = `${params.get("base_asset_code")}:${params.get("base_asset_issuer")}`;
  const midnight = Number(params.get("end_time")) - UTC_DAY_MS;
  const path = transactionDexPath(asset, midnight);
  if (!path) return false;
  const expected = new URL(path, ORION_ORIGIN).searchParams;
  expected.sort();
  params.sort();
  const query = params.toString();
  if (query === expected.toString()) return true;
  // Open pages built before the wider overlap still use the one-bucket window.
  expected.set("start_time", String(midnight - STEP));
  return query === expected.toString();
}

export function parseTransactionDexHistory(value: unknown, path: string, capturedAt: number) {
  if (!Number.isSafeInteger(capturedAt) || capturedAt < 0) throw Error("Invalid trade aggregation observation time.");
  const { byTime, resolution, coverage } = parseBoundedAggregationPage(value, path);
  const { resolution_ms: reportedResolution, offset_ms: offset, bucket_alignment: alignment, partial_latest_bucket: partial } = coverage ?? {};
  if ((reportedResolution !== undefined && reportedResolution !== resolution) ||
    (offset !== undefined && offset !== 0) || (alignment !== undefined && alignment !== "utc"))
    throw Error("Orion returned observations for a different trade aggregation window.");
  if (partial !== undefined && typeof partial !== "boolean")
    throw Error("Orion returned invalid trade aggregation completion.");
  if (partial && byTime.size) byTime.delete(Math.max(...byTime.keys()));
  // A cached window cannot certify a bucket that was still open when fetched.
  for (const timestamp of byTime.keys()) {
    if (timestamp + resolution > capturedAt) byTime.delete(timestamp);
  }
  return byTime;
}

/** Read one of the two most recently completed DEX periods. */
export function transactionDexReference(
  history: ReadonlyMap<number, { avg: string }> | undefined,
  at: number,
) {
  if (!history || !Number.isFinite(at)) return null;
  const close = Math.floor(at / STEP) * STEP;
  for (const timestamp of [close - STEP, close - DEX_LOOKBACK_MS]) {
    const price = Number(history.get(timestamp)?.avg);
    if (Number.isFinite(price) && price > 0) return { price, timestamp };
  }
  return null;
}
