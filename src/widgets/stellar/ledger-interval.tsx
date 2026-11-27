"use client";

import { Clock20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, UNIT } from "./_parts";
import { BarStrip } from "./_records-parts";

/** Stellar · small. The average close interval across the loaded ledgers, over each adjacent interval as a bar. */
export function LedgerIntervalWidget({ index, average, intervals, count }: { index?: number; /** Seconds, or null when no adjacent ledgers are loaded. */ average: number | null; intervals: number[]; count: number }) {
  return (
    <Widget size="small" index={index} label="Average close interval">
      <WidgetHeader icon={<Clock20Filled />} tint="var(--ios-blue)" title="Close interval" subtitle="Average · loaded ledgers" />
      <div className="mt-2.5 flex items-baseline gap-1">
        <span className={cn(HERO, "tabular")}>{average !== null ? `${average.toFixed(2)}s` : "—"}</span>
        <span className={UNIT}>mean</span>
      </div>
      <p className={META}>{number(count)} adjacent ledger intervals</p>
      <BarStrip values={intervals.slice(-36)} tint="var(--ios-blue)" index={index} className="mt-auto h-11" />
    </Widget>
  );
}
