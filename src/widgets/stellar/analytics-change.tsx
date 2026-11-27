"use client";

import { ArrowTrending20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, Placeholder } from "./_parts";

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
  // The bar saturates at ±100%: beyond that the figure carries the size.
  const reach = known ? Math.min(1, Math.abs(change!) / 100) : 0;
  return (
    <Widget size="small" index={index} label="Period change">
      <WidgetHeader icon={<ArrowTrending20Filled />} tint={known ? (up ? "var(--ios-green)" : "var(--ios-red)") : "var(--ios-indigo)"} title="Period change" subtitle="vs previous period" />
      <div className="mt-2.5">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : known ? (
          <AnimatedNumber value={change! / 100} format={{ style: "percent", maximumFractionDigits: 2, signDisplay: "always" }} className={cn(HERO, up ? "text-ios-green" : "text-ios-red")} />
        ) : (
          <span className={HERO}>—</span>
        )}
      </div>
      <p className={META} title={reason ?? note}>
        {loading ? "Loading the period…" : known ? note : (reason ?? "Change unavailable")}
      </p>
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
    </Widget>
  );
}
