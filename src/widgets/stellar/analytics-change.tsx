"use client";

import { ArrowTrending20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { cn } from "@/lib/utils";
import { entranceDelay, HERO, rounded } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. The selected period against the one before it: the change as rolling digits, and a bar that grows left or right of zero. */
export function AnalyticsChangeWidget({
  index,
  change,
  note,
  reason,
  loading,
}: {
  index?: number;
  /** Percentage change, or null when it cannot be computed. */
  change: number | null;
  note: string;
  /** Why there is no change to show. */
  reason?: string;
  loading: boolean;
}) {
  const known = change !== null && Number.isFinite(change);
  const up = known && change! >= 0;
  // The tone follows the change as its digits show it, so a change that rounds to none is neutral.
  const shown = known ? rounded(change!, 2) : 0;
  // The bar saturates at ±100%: beyond that the figure carries the size.
  const reach = known ? Math.min(1, Math.abs(change!) / 100) : 0;
  return (
    <FigureTile
      index={index}
      label="Period change"
      icon={<ArrowTrending20Filled />}
      tint={shown > 0 ? "var(--ios-green)" : shown < 0 ? "var(--ios-red)" : "var(--ios-indigo)"}
      title="Period change"
      subtitle="vs previous period"
      figure={reading(known ? change : null, loading, reason ?? "Change unavailable")}
      draw={(value) => (
        <AnimatedNumber
          value={value / 100}
          format={{ style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" }}
          className={cn(HERO, shown > 0 ? "text-ios-green" : shown < 0 ? "text-ios-red" : undefined)}
        />
      )}
      note={loading ? "Loading the period…" : <span title={note}>{note}</span>}
    >
      <div className="mt-auto flex flex-col gap-1.5" aria-hidden>
        <div className="relative h-2 rounded-full bg-fill-secondary">
          <span className="absolute inset-y-[-3px] left-1/2 w-px -translate-x-1/2 bg-[var(--ant-color-text-tertiary)]" />
          <motion.span
            className={cn("absolute inset-y-0 rounded-full", up ? "left-1/2 bg-ios-green" : "right-1/2 bg-ios-red")}
            initial={{ width: 0 }}
            animate={{ width: `${reach * 50}%` }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
          />
        </div>
        <div className="flex justify-between text-[10px] leading-none text-tertiary tabular">
          <span>−100%</span>
          <span>0</span>
          <span>+100%</span>
        </div>
      </div>
    </FigureTile>
  );
}
