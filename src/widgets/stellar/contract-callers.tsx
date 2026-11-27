"use client";

import { People20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META, Placeholder } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/** Stellar · small. Distinct accounts that called a contract in the rolling day, over bars of the contracts with the most callers; hover a bar for its contract. */
export function ContractCallersWidget({
  index,
  callers,
  loading,
  leaders,
}: {
  index?: number;
  callers: number | null;
  loading: boolean;
  /** Contracts by distinct callers, most first. */
  leaders: { name: string; callers: number }[];
}) {
  const bars = leaders.filter((item) => item.callers > 0).slice(0, 10);
  const max = Math.max(1, ...bars.map((item) => item.callers));
  return (
    <Widget size="small" index={index} label="Unique callers in the rolling 24 hours">
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Callers" subtitle="Rolling 24h" />
      <div className="mt-2.5">{loading ? <Placeholder className="h-7 w-24" /> : callers === null ? <span className={HERO}>—</span> : <AnimatedNumber value={callers} className={HERO} />}</div>
      <p className={`${META} ${TIGHT_HIDE}`}>{callers === null && !loading ? "Callers unavailable" : "Distinct accounts"}</p>
      <div className="mt-auto flex h-9 shrink-0 items-end gap-1">
        {bars.length ? (
          bars.map((item, i) => (
            <Tooltip key={item.name + i} title={`${item.name}: ${item.callers.toLocaleString("en-US")} callers`}>
              <div className="flex h-full min-w-0 flex-1 items-end">
                <motion.span
                  className={`block w-full origin-bottom rounded-[3px] ${i === 0 ? "bg-ios-teal" : "bg-ios-teal/40"}`}
                  style={{ height: `${Math.max(10, (Math.sqrt(item.callers) / Math.sqrt(max)) * 100)}%` }}
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: entranceDelay(index) + i * 0.03, type: "spring", stiffness: 260, damping: 26 }}
                />
              </div>
            </Tooltip>
          ))
        ) : (
          <span className="mb-1 text-[10px] leading-none text-tertiary">Per-contract callers unavailable</span>
        )}
      </div>
    </Widget>
  );
}
