"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META, Placeholder } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const TINTS = ["var(--ios-purple)", "var(--ios-indigo)", "var(--ios-blue)", "var(--ios-teal)", "var(--ios-mint)"];

/** Stellar · small. Observed contract calls in the rolling day, over how much of them the five busiest contracts hold; hover a segment for the contract. */
export function ContractInvocationsWidget({
  index,
  calls,
  loading,
  leaders,
}: {
  index?: number;
  calls: number | null;
  loading: boolean;
  /** The busiest contracts' own call counts, for the concentration bar. */
  leaders: { name: string; calls: number }[];
}) {
  const top = calls ? leaders.slice(0, 5).filter((item) => item.calls > 0 && item.calls <= calls) : [];
  const held = calls ? top.reduce((sum, item) => sum + item.calls, 0) / calls : 0;
  return (
    <Widget size="small" index={index} label="Invocations in the rolling 24 hours">
      <WidgetHeader icon={<Flash20Filled />} tint="var(--ios-orange)" title="Invocations" subtitle="Rolling 24h" />
      <div className="mt-2.5">
        {loading ? <Placeholder className="h-7 w-24" /> : calls === null ? <span className={HERO}>—</span> : <AnimatedNumber value={calls} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>{calls === null && !loading ? "Calls unavailable" : "Observed contract calls"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-fill-secondary">
          {top.map((item, i) => (
            <Tooltip key={item.name + i} title={`${item.name}: ${((item.calls / calls!) * 100).toFixed(1)}% of calls`}>
              <motion.span
                className="h-full origin-left rounded-full"
                style={{ width: `${(item.calls / calls!) * 100}%`, background: TINTS[i] }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: entranceDelay(index) + i * 0.05, type: "spring", stiffness: 120, damping: 22 }}
              />
            </Tooltip>
          ))}
        </div>
        <p className="text-[10px] leading-none whitespace-nowrap text-tertiary tabular">{top.length ? `Top ${top.length} hold ${(held * 100).toFixed(0)}%` : "Concentration unavailable"}</p>
      </div>
    </Widget>
  );
}
