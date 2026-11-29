"use client";

import type { Format } from "@number-flow/react";
import { ArrowCircleDown20Filled, ArrowCircleUp20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META, Placeholder, Spark, UNIT } from "./_parts";
import type { TrendPoint } from "./_assets-parts";

/** Stellar · small. The highest or lowest price of the charted period: the figure, the date it was observed, and the period's line with that point picked out. */
export function AssetPriceExtremeWidget({
  index,
  kind,
  points,
  period,
  unit,
  format,
  when,
  loading,
}: {
  index?: number;
  kind: "high" | "low";
  /** The charted period, oldest first; a missing observation is a null value. */
  points: TrendPoint[];
  period: string;
  unit: string;
  format: (value: number) => Format;
  /** A point's label as a date for the note. */
  when: (label: string) => string;
  loading: boolean;
}) {
  const high = kind === "high";
  const tint = high ? "var(--ios-green)" : "var(--ios-red)";
  let at = -1;
  points.forEach((point, i) => {
    if (point.value === null) return;
    if (at < 0 || (high ? point.value > points[at].value! : point.value < points[at].value!)) at = i;
  });
  const found = at >= 0 ? points[at] : null;
  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  const observed = values.length;
  // The line's own geometry (see Spark): 97% of the width; 43 units down for the low, 7 for the high, of 48.
  const low = Math.min(...values),
    spread = Math.max(...values) - low,
    span = spread || 1;
  // A period with no movement has no high or low to pick out: it is drawn as the level line it is.
  const level = observed > 1 && spread === 0;
  const top = found ? ((43 - ((found.value! - low) / span) * 36) / 48) * 100 : 0;
  const left = points.length > 1 ? (at / (points.length - 1)) * 97 : 0;
  return (
    <Widget size="small" index={index} label={`Period ${kind}`}>
      <WidgetHeader icon={high ? <ArrowCircleUp20Filled /> : <ArrowCircleDown20Filled />} tint={tint} title={high ? "Period high" : "Period low"} subtitle={period} />
      {/* Its own container: in a phone's narrow cell the figure steps down a size, so it keeps its unit. */}
      <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-24" /> : found ? <AnimatedNumber value={found.value!} format={format(found.value!)} className={`${HERO} @max-[170px]:text-[21px] @max-[170px]:leading-7`} /> : <span className={HERO}>—</span>}
        <span className={UNIT}>{unit}</span>
      </div>
      <p className={META}>{loading ? "Loading…" : level ? "Level across the period" : found ? when(found.label) : "No observation in this period"}</p>
      {level ? (
        <div aria-hidden className="relative -mx-4 mt-auto -mb-4 h-[52px]">
          <span className="absolute inset-x-0 top-1/2 h-[1.8px] -translate-y-1/2" style={{ background: tint }} />
        </div>
      ) : (
        <div className="relative -mx-4 mt-auto -mb-4">
          <Spark values={points.map((point) => point.value)} tint={tint} index={index} height={52} live={false} className="m-0!" />
          {found && observed > 1 && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--widget-surface)]"
              style={{ left: `clamp(6px, ${left}%, calc(100% - 6px))`, top: `${top}%`, background: tint }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: entranceDelay(index) + 0.2, duration: 0.3 }}
            />
          )}
        </div>
      )}
      </div>
    </Widget>
  );
}
