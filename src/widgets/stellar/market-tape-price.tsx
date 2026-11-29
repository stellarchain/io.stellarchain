"use client";

import { DataLine20Filled } from "@fluentui/react-icons";
import { marketLabel, type MarketIdentity } from "@/lib/market-identity";
import { assetCode } from "@/lib/explorer-discovery";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ChangeTag, ExactText } from "./_markets-parts";
import { META, Placeholder, Spark, UNIT } from "./_parts";

/**
 * Stellar · large. The price of the newest loaded trade, as its exact ratio
 * rounded for display, with how far it sits from the oldest loaded trade and
 * every loaded execution price as a line. It reads only the trades in the table.
 */
export function MarketTapePriceWidget({
  index,
  identity,
  price,
  prices,
  span,
  loading,
}: {
  index?: number;
  identity: MarketIdentity;
  /** The newest loaded trade's price, already rounded for display. */
  price: string | null;
  /** Execution prices of the loaded trades, oldest first. */
  prices: number[];
  /** What the loaded trades cover, for example "50 trades · 26 Nov, 17:03 to 20:21 UTC". */
  span: string | null;
  loading: boolean;
}) {
  const base = assetCode(identity.base), quote = assetCode(identity.counter);
  const first = prices[0],
    last = prices.at(-1);
  const moved = prices.length > 1 && first !== undefined && last !== undefined && first > 0 ? ((last - first) / first) * 100 : null;
  const tint = moved === null || moved === 0 ? "var(--ios-blue)" : moved > 0 ? "var(--ios-green)" : "var(--ios-red)";
  return (
    <Widget size="large" index={index} label={`${marketLabel(identity)} price across the loaded trades`}>
      <WidgetHeader
        icon={<DataLine20Filled />}
        tint="var(--ios-blue)"
        title="Execution price"
        subtitle={`${quote} per ${base} · newest loaded trade`}
        extra={moved !== null && <ChangeTag value={moved} text={`${moved > 0 ? "+" : ""}${moved.toFixed(2)}%`} />}
      />
      <div className="mt-3 flex min-w-0 items-baseline gap-1.5">
        {loading ? <Placeholder className="h-[34px] w-44" /> : <ExactText text={price ?? "—"} className="min-w-0 truncate text-[34px] leading-none font-semibold tracking-tight text-heading tabular" />}
        <span className={UNIT}>{quote}</span>
      </div>
      <p className={`${META} mt-1`}>{loading ? "Reading trades…" : (span ?? "No trades loaded for this venue")}</p>
      <p className="mt-3 text-[10px] leading-none text-tertiary">{prices.length > 1 ? "Loaded executions, oldest to newest · change against the oldest" : "A line needs two loaded trades"}</p>
      <Spark values={prices} tint={tint} index={index} height={150} live={false} />
    </Widget>
  );
}
