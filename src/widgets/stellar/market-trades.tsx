"use client";

import { Pulse20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { BarStrip, Figure } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/**
 * Stellar · small. Trades in the rolling 24 hours with rolling digits and the
 * hourly pace they amount to, over a strip of the chart period's trades per
 * bucket.
 */
export function MarketTradesWidget({
  index,
  trades,
  series,
  period,
  loading,
}: {
  index?: number;
  trades: number | null | undefined;
  /** Trades per bucket of the chart period, oldest first; null where nothing traded. */
  series: (number | null)[] | null;
  period: string | null;
  loading: boolean;
}) {
  return (
    <Widget size="small" index={index} label="Trades in the rolling 24 hours">
      <WidgetHeader icon={<Pulse20Filled />} tint="var(--ios-orange)" title="24h trades" subtitle={series && period ? `Bars · ${period.replace(" of the chart", "")}` : "Rolling 24 hours"} />
      <div className="mt-2.5 min-w-0" title={trades == null ? "Not reported" : `${number(trades)} trades`}>
        {loading ? (
          <Placeholder className="h-7 w-20" />
        ) : trades == null ? (
          <span className={HERO}>—</span>
        ) : (
          <Figure value={trades} format={trades >= 10_000_000 ? { notation: "compact", maximumFractionDigits: 2 } : undefined} className={HERO} />
        )}
      </div>
      <p className={META}>{trades == null ? "No trade count reported" : `≈ ${number(Math.round(trades / 24))} an hour`}</p>
      <BarStrip values={series ?? []} tint="var(--ios-orange)" index={index} className="mt-auto" />
    </Widget>
  );
}
