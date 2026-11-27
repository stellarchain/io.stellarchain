"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/** Stellar · small. Calls to one contract in the selected period, over a bar split between calls that succeeded and calls that failed. An unknown outcome leaves the bar neutral. */
export function ContractCallsWidget({
  index,
  calls,
  failed,
  period,
  note,
}: {
  index?: number;
  calls: number | null;
  /** Failed calls, or null when outcomes are not covered. */
  failed: number | null;
  period: string;
  note: string;
}) {
  const known = calls !== null && calls > 0 && failed !== null;
  const failedShare = known ? failed / calls : 0;
  return (
    <Widget size="small" index={index} label={`Calls, ${period}`}>
      <WidgetHeader icon={<Flash20Filled />} tint="var(--ios-orange)" title="Calls" subtitle={period} />
      <div className="mt-2.5" title={calls === null ? undefined : calls.toLocaleString("en-US")}>
        {calls === null ? <span className={HERO}>—</span> : <AnimatedNumber value={calls} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>{note}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
          {known && (
            <>
              <motion.span className="h-full origin-left rounded-full bg-ios-green" style={{ width: `${(1 - failedShare) * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }} />
              {failed > 0 && (
                <motion.span
                  className="h-full min-w-[3px] origin-left rounded-full bg-ios-red"
                  style={{ width: `${failedShare * 100}%` }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: entranceDelay(index) + 0.1, type: "spring", stiffness: 120, damping: 22 }}
                />
              )}
            </>
          )}
        </div>
        <p className="truncate text-[10px] leading-none text-tertiary tabular">{known ? `${(calls - failed).toLocaleString("en-US")} ok · ${failed.toLocaleString("en-US")} failed` : calls === 0 ? "No calls in this period" : "Outcome coverage unavailable"}</p>
      </div>
    </Widget>
  );
}
