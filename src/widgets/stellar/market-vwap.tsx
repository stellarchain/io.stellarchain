"use client";

import { TargetArrow20Filled } from "@fluentui/react-icons";
import { marketDisplayDecimal } from "@/lib/market-detail";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { ExactText, Meter } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/** How far either side of the VWAP the meter reads, in percent. */
const BAND = 5;

/**
 * Stellar · small. The 24h volume-weighted average price, exactly as reported,
 * over a meter that swings from the centre by how far the last price is above
 * or below it.
 */
export function MarketVwapWidget({ index, vwap, price, quote, loading }: { index?: number; vwap: string | null | undefined; price: string | null | undefined; quote: string; loading: boolean }) {
  const reference = vwap != null ? Number(vwap) : NaN,
    last = price != null ? Number(price) : NaN;
  const deviation = Number.isFinite(reference) && reference > 0 && Number.isFinite(last) ? ((last - reference) / reference) * 100 : null;
  const above = (deviation ?? 0) >= 0;
  // The exact figure keeps every digit, so a long one steps down a size instead of losing its end.
  const shown = marketDisplayDecimal(vwap ?? null, 11);
  return (
    <Widget size="small" index={index} label="24h volume-weighted average price">
      <WidgetHeader icon={<TargetArrow20Filled />} tint="var(--ios-orange)" title="24h VWAP" subtitle={quote} />
      <div className="mt-2.5 min-w-0">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : (
          <ExactText text={shown} title={vwap ?? "Not reported"} className={cn(HERO, "block truncate leading-7 tabular", shown.length > 10 ? "text-[15px]" : shown.length > 8 ? "text-[18px]" : "text-[22px]")} />
        )}
      </div>
      <p className={META}>{deviation === null ? "Last against VWAP unavailable" : `Last is ${Math.abs(deviation).toFixed(2)}% ${above ? "above" : "below"}`}</p>
      <Meter value={deviation} band={BAND} index={index} centre="bg-ios-orange" labels={[`−${BAND}%`, "VWAP", `+${BAND}%`]} className="mt-auto" />
    </Widget>
  );
}
