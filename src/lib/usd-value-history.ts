import { CEX_INTERVAL_SECONDS, quoteInXlm, referenceValue, type CexCandle } from "./cex-prices";
import { USDC, type PriceDay } from "./explorer-discovery";
import { dayOffset } from "./analytics-model";
import type { AccountValueHistory } from "./account-value-history";
const SCALE = BigInt("1000000000000000000");
export function usdcHistoryValue(
  value: string | null,
  date: string,
  dex: PriceDay[],
  candles: CexCandle[],
): string | null {
  if (value === null) return null;
  if (/^0(\.0+)?$/.test(value)) return "0";
  const days = dex.filter((d) => d.timestamp.slice(0, 10) === date);
  const from = Date.parse(date + "T00:00:00Z") / 1000;
  const to = from + CEX_INTERVAL_SECONDS["1d"];
  const bars = candles.filter(
    (b) =>
      b.unix_ts >= from &&
      b.unix_ts < to &&
      b.interval === "1d" &&
      b.quote === "USD",
  );
  if (
    days.length !== 1 ||
    bars.length !== 1 ||
    !Array.isArray(days[0].breakdown)
  )
    return null;
  const xlm = quoteInXlm(USDC, days[0].breakdown);
  const units =
    xlm !== null ? referenceValue(value, String(xlm * bars[0].close)) : null;
  return units === null
    ? null
    : (units / SCALE).toString() +
        "." +
        (units % SCALE).toString().padStart(18, "0");
}
/** Convert each dated USDC estimate using that day's DEX FX and CEX close.
 * This remains a daily reference estimate; gaps never use today's exchange rate.
 */
export function usdAccountHistory(
  data: AccountValueHistory,
  dex: PriceDay[],
  candles: CexCandle[],
): AccountValueHistory {
  const gaps = [...data.coverage.gaps];
  const points = data.points.map((p) => {
    const value = usdcHistoryValue(p.value, p.date, dex, candles);
    const priced_value = usdcHistoryValue(p.priced_value, p.date, dex, candles);
    if (p.value !== null && value === null)
      gaps.push({
        from: p.date + "T00:00:00Z",
        to: dayOffset(p.date, 1) + "T00:00:00Z",
        reason: "Dated USD conversion reference unavailable",
      });
    return {
      ...p,
      value,
      priced_value,
      coordinate: value === null ? null : Number(value),
      state:
        p.value !== null && value === null ? ("unavailable" as const) : p.state,
    };
  });
  const valued = points.filter((p) => p.coordinate !== null).length;
  return {
    ...data,
    quote_asset: "USD",
    points,
    buckets: points,
    coverage: {
      status:
        valued === 0
          ? "unavailable"
          : valued === points.length && data.coverage.status === "complete"
            ? "complete"
            : "partial",
      gaps,
    },
  };
}
