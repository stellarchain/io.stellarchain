"use client";

import { CalendarCheckmark20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";
import { ShareTrack } from "./_assets-parts";

/** Stellar · small. How much of the charted period has a price at all: observed periods of the total, with one mark per period (filled when observed) or a track when there are too many to draw. */
export function AssetPriceCoverageWidget({
  index,
  observed,
  total,
  cells,
  unit,
  period,
  note,
  loading,
}: {
  index?: number;
  observed: number;
  total: number;
  /** One entry per period, oldest first: whether it has an observation. Omit when there are too many to draw. */
  cells?: boolean[];
  /** What a period is: days, weeks or candles. */
  unit: string;
  period: string;
  /** Says what a missing period means for this source. */
  note: string;
  loading: boolean;
}) {
  const share = total > 0 ? (observed / total) * 100 : null;
  const full = total > 0 && observed === total;
  const tint = full ? "var(--ios-green)" : "var(--ios-yellow)";
  const delay = entranceDelay(index);
  return (
    <Widget size="small" index={index} label="Price coverage">
      <div className="@container flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<CalendarCheckmark20Filled />}
          tint={tint}
          title="Coverage"
          subtitle={period}
        />
        <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
          {loading ? (
            <Placeholder className="h-7 w-16" />
          ) : total > 0 ? (
            <AnimatedNumber value={observed} className={HERO} />
          ) : (
            <span className={HERO}>—</span>
          )}
          <span className={cn(UNIT, "truncate")}>
            {total > 0 ? `of ${total.toLocaleString("en-US")}` : unit}
            {total > 0 && <span className="@max-[240px]:hidden"> {unit}</span>}
          </span>
        </div>
        <p className={META}>
          {loading
            ? "Loading…"
            : total > 0
              ? note
              : "Nothing returned for this period"}
        </p>
        <div className="mt-auto" aria-hidden>
          {cells && cells.length <= 62 ? (
            <div className="flex flex-wrap gap-[3px]">
              {cells.map((seen, i) => (
                <motion.span
                  key={i}
                  className={cn(
                    "size-[7px] rounded-[2px]",
                    !seen && "bg-fill-secondary",
                  )}
                  style={seen ? { background: tint } : undefined}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: delay + i * 0.008, duration: 0.2, ease: "easeOut" }}
                />
              ))}
            </div>
          ) : (
            <ShareTrack share={share} tint={tint} index={index} />
          )}
        </div>
      </div>
    </Widget>
  );
}
