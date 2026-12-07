"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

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
    <FigureTile
      index={index}
      label="Calls in the rolling 24 hours"
      icon={<Flash20Filled />}
      tint="var(--ios-orange)"
      title="Calls"
      subtitle="Rolling 24h"
      figure={reading(calls, loading, "Calls unavailable")}
      format={{ notation: "compact", maximumFractionDigits: 2 }}
      note="Observed contract calls"
      tight
    >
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
    </FigureTile>
  );
}
