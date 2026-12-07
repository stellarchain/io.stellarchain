"use client";

import { DataBarVertical20Filled, Money20Filled } from "@fluentui/react-icons";
import { cn } from "@/lib/utils";
import { BarStrip, Figure } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/**
 * Stellar · small. Rolling 24h volume in the base or the quote asset, over a
 * strip of the chart period's volume per bucket. The exact amount is the
 * figure's tooltip; the rolling digits are a rounded reading of it.
 */
// A long figure steps down a size on a phone's cell, so its unit is never the part that is cut.
const VOLUME = { notation: "compact", maximumFractionDigits: 2 } as const;

export function MarketVolumeWidget({
  index,
  side,
  code,
  value,
  series,
  period,
  loading,
}: {
  index?: number;
  side: "base" | "quote";
  code: string;
  /** The exact 24h volume, as reported. */
  value: string | null | undefined;
  /** Volume per bucket of the chart period, oldest first; null where nothing traded. */
  series: (number | null)[] | null;
  /** What the strip covers, for example "30 days". */
  period: string | null;
  loading: boolean;
}) {
  const base = side === "base";
  const tint = base ? "var(--ios-blue)" : "var(--ios-indigo)";
  const amount = value == null ? null : Number(value);
  return (
    <FigureTile
      index={index}
      label={`24h volume in ${code}, the ${side} asset`}
      icon={base ? <DataBarVertical20Filled /> : <Money20Filled />}
      tint={tint}
      title={base ? "Base volume" : "Quote volume"}
      subtitle={`24h · ${code}`}
      figure={reading(amount, loading, "Volume not reported")}
      draw={(shown) => (
        <span title={`${value} ${code}`} className="min-w-0 leading-none">
          <Figure value={shown} format={VOLUME} className={cn(HERO, new Intl.NumberFormat("en-US", VOLUME).format(shown).length > 6 && "max-sm:text-[22px]")} />
        </span>
      )}
      unit={<span className="shrink-0">{code}</span>}
      note={series && period ? `Bars · ${period}` : loading ? "Reading the chart period…" : "No chart history for the bars"}
    >
      <BarStrip values={series ?? []} tint={tint} index={index} className="mt-auto" />
    </FigureTile>
  );
}
