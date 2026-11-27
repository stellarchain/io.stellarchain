"use client";

import { ArrowAutofitWidth20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";

/** Stellar · small. How far the price moved inside the charted period: the spread between its low and high, and a track with the latest price placed between them. */
export function AssetPriceRangeWidget({
  index,
  low,
  high,
  last,
  period,
  label,
  loading,
}: {
  index?: number;
  low: number | null;
  high: number | null;
  /** The latest observation, placed on the track. */
  last: number | null;
  period: string;
  /** Formats a price for the track's ends. */
  label: (value: number) => string;
  loading: boolean;
}) {
  const known = low !== null && high !== null && low > 0;
  const spread = known ? (high / low - 1) * 100 : null;
  const position = known && last !== null && high > low ? ((last - low) / (high - low)) * 100 : known && last !== null ? 50 : null;
  return (
    <Widget size="small" index={index} label="Period range">
      <WidgetHeader icon={<ArrowAutofitWidth20Filled />} tint="var(--ios-orange)" title="Range" subtitle={period} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
        {loading ? (
          <Placeholder className="h-7 w-20" />
        ) : spread === null ? (
          <span className={HERO}>—</span>
        ) : (
          <AnimatedNumber value={spread / 100} format={{ style: "percent", maximumFractionDigits: spread < 10 ? 2 : 1 }} className={HERO} />
        )}
        <span className={UNIT}>spread</span>
      </div>
      <p className={META}>{loading ? "Loading…" : position === null ? "Not enough observations" : `Latest at ${Math.round(position)}% of range`}</p>
      <div className="mt-auto">
        <div className="relative h-2 rounded-full bg-gradient-to-r from-ios-red/35 via-fill-secondary to-ios-green/35" aria-hidden>
          {position !== null && (
            <motion.span
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--ant-color-text-heading)] ring-2 ring-[var(--widget-surface)]"
              initial={{ left: "50%", opacity: 0 }}
              // In whole percents: a live price would otherwise re-animate the marker on every tick for a move nobody can see.
              animate={{ left: `${Math.round(Math.min(100, Math.max(0, position)))}%`, opacity: 1 }}
              transition={{ delay: entranceDelay(index), duration: 0.4, ease: "easeOut" }}
            />
          )}
        </div>
        <div className="mt-1.5 flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">{known ? label(low) : "—"}</span>
          <span className="truncate">{known ? label(high) : "—"}</span>
        </div>
      </div>
    </Widget>
  );
}
