"use client";

import { Pulse20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { BarStrip, Figure } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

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
    <FigureTile
      index={index}
      label="Trades in the rolling 24 hours"
      icon={<Pulse20Filled />}
      tint="var(--ios-orange)"
      title="24h trades"
      subtitle={series && period ? `Bars · ${period.replace(" of the chart", "")}` : "Rolling 24 hours"}
      figure={reading(trades, loading, "No trade count reported")}
      draw={(count) => (
        <span title={`${number(count)} trades`} className="min-w-0 leading-none">
          <Figure value={count} format={count >= 10_000_000 ? { notation: "compact", maximumFractionDigits: 2 } : undefined} className={HERO} />
        </span>
      )}
      note={trades == null ? "Reading the trade count" : `≈ ${number(Math.round(trades / 24))} an hour`}
    >
      <BarStrip values={series ?? []} tint="var(--ios-orange)" index={index} className="mt-auto" />
    </FigureTile>
  );
}
