"use client";

import { MathFormula20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Track, TIGHT_HIDE } from "./_contracts-parts";
import { entranceDelay, Placeholder } from "./_parts";

/** Stellar · medium. The functions called most across all contracts in the rolling day, each with its share of calls as a track that fills in order. */
export function ContractTopFunctionsWidget({
  index,
  functions,
  loading,
}: {
  index?: number;
  functions: { name: string; calls: number; share: number | null }[];
  loading: boolean;
}) {
  const rows = functions.slice(0, 4);
  return (
    <Widget size="medium" index={index} label="Top contract functions">
      <WidgetHeader icon={<MathFormula20Filled />} tint="var(--ios-indigo)" title="Top functions" subtitle="Network-wide · rolling 24h" />
      {loading ? (
        <div className="mt-2 flex flex-1 flex-col justify-around">
          {Array.from({ length: 4 }, (_, i) => (
            <Placeholder key={i} className="h-4 w-full" />
          ))}
        </div>
      ) : rows.length ? (
        <ul className="mt-1.5 flex flex-1 flex-col justify-around">
          {rows.map((row, i) => (
            <motion.li
              key={row.name}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 300, damping: 34 }}
              className={cn("flex h-[27px] items-center gap-2.5", i > 0 && "border-t-[0.5px] border-split", i > 1 && TIGHT_HIDE)}
            >
              <span className="w-[38%] min-w-0 shrink-0 truncate font-mono text-[12px] font-semibold text-heading" title={row.name + "()"}>
                {row.name}
                <span className="text-tertiary">()</span>
              </span>
              <Track share={(row.share ?? 0) / 100} tint="var(--ios-indigo)" index={index} order={i} className="min-w-0 flex-1" />
              <span className="w-[44px] shrink-0 text-right text-[12px] font-medium text-heading">
                <AnimatedNumber value={row.calls} format={{ notation: "compact", maximumFractionDigits: 1 }} />
              </span>
              <span className="w-[40px] shrink-0 rounded-full bg-fill-tertiary py-px text-center text-[11px] font-semibold text-secondary tabular">{row.share === null ? "—" : row.share.toFixed(row.share >= 10 ? 0 : 1) + "%"}</span>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="m-auto text-center text-[12px] text-tertiary">Function activity is unavailable for this window.</p>
      )}
    </Widget>
  );
}
