"use client";

import { MathFormula20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const TINTS = ["var(--ios-purple)", "var(--ios-indigo)", "var(--ios-teal)", "var(--ios-orange)"];

/** Stellar · small. Which functions the loaded calls invoked: how many distinct ones, and their shares as one segmented bar. Hover a segment for the function. */
export function ContractCallFunctionsWidget({ index, calls }: { index?: number; calls: { function_name: string }[] }) {
  const counts = new Map<string, number>();
  for (const call of calls) if (call.function_name) counts.set(call.function_name, (counts.get(call.function_name) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((sum, [, count]) => sum + count, 0);
  const top = ranked.slice(0, 4);
  return (
    <Widget size="small" index={index} label="Functions in the loaded calls">
      <WidgetHeader icon={<MathFormula20Filled />} tint="var(--ios-purple)" title="Functions" subtitle="Loaded calls" />
      <div className="mt-2.5 flex items-baseline gap-1">
        {total ? <AnimatedNumber value={ranked.length} className={HERO} /> : <span className={HERO}>—</span>}
        <span className={UNIT}>{ranked.length === 1 ? "function" : "functions"}</span>
      </div>
      <p className={`${META} ${TIGHT_HIDE} font-mono`}>{top[0] ? `${top[0][0]}() · ${((top[0][1] / total) * 100).toFixed(0)}%` : "No loaded calls"}</p>
      <div className="mt-auto flex h-2 gap-0.5 overflow-hidden rounded-full bg-fill-secondary">
        {top.map(([name, count], i) => (
          <Tooltip key={name} title={`${name}(): ${count.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} loaded calls`}>
            <motion.span
              className="h-full min-w-[3px] origin-left rounded-full"
              style={{ width: `${(count / total) * 100}%`, background: TINTS[i] }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: entranceDelay(index) + i * 0.05, type: "spring", stiffness: 120, damping: 22 }}
            />
          </Tooltip>
        ))}
      </div>
    </Widget>
  );
}
