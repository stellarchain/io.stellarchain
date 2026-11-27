"use client";

import { DataHistogram20Filled } from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { BarStrip, Figure } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

// Three significant digits at any scale: a median of 0.0000694 must not read as 0.
const SIZE = { notation: "compact", maximumSignificantDigits: 3 } as const;

/** Stellar · medium. How large the loaded trades are in the base asset: the median trade as the hero, beside every loaded trade as a bar in the order it executed. */
export function MarketTapeSizesWidget({ index, base, sizes, loading }: { index?: number; base: string; /** Base amounts of the loaded trades, oldest first. */ sizes: number[]; loading: boolean }) {
  const ranked = [...sizes].sort((a, b) => a - b);
  const middle = ranked.length >> 1;
  const median = ranked.length ? (ranked.length % 2 ? ranked[middle] : (ranked[middle - 1] + ranked[middle]) / 2) : null;
  return (
    <Widget size="medium" index={index} label="Sizes of the loaded trades">
      <WidgetHeader icon={<DataHistogram20Filled />} tint="var(--ios-indigo)" title="Trade size" subtitle={`Median of the loaded trades · ${base}`} />
      <div className="mt-auto flex min-w-0 items-end gap-4">
        <div className="flex min-w-0 shrink-0 flex-col">
          <div className="flex items-baseline gap-1.5">
            {loading ? <Placeholder className="h-7 w-20" /> : median === null ? <span className={HERO}>—</span> : <Figure value={median} format={SIZE} className={HERO} />}
            <span className={UNIT}>{base}</span>
          </div>
          <p className={`${META} mt-1`}>{ranked.length ? `Largest ${new Intl.NumberFormat("en-US", SIZE).format(ranked.at(-1)!)}` : "No trades loaded"}</p>
        </div>
        <BarStrip values={sizes.slice(-60)} tint="var(--ios-indigo)" index={index} className="h-14 max-h-14" />
      </div>
    </Widget>
  );
}
