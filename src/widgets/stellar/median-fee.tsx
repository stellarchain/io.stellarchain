"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { stroopsToXlm } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

const LEVELS = ["p10", "p50", "p90", "p99"] as const;

/** Stellar · small. The median fee charged per operation, with the p10 to p99 spread as bars on a log scale; hover a bar for its exact figure. */
export function MedianFeeWidget({ index }: { index?: number }) {
  const { fees, ledgers, error } = useStellar();
  const charged = fees?.fee_charged as Record<string, string> | undefined;
  const value = (level: string) => (charged && /^\d+$/.test(charged[level] ?? "") ? charged[level] : null);
  const median = value("p50");
  const spread = LEVELS.map((level) => ({ level, fee: value(level) }));
  const top = Math.log10(Math.max(100, ...spread.map((item) => Number(item.fee ?? 0))) + 1);
  const loading = !fees && !ledgers.length && !error;
  return (
    <Widget size="small" index={index} label="Median fee">
      <WidgetHeader
        icon={<Money20Filled />}
        tint="var(--ios-purple)"
        title="Median fee"
        subtitle="Per operation"
        extra={<OpenLink href="/analytics?metric=fees/p50&section=performance" label="Open fee analytics" />}
      />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-20" /> : median === null ? <span className={HERO}>—</span> : <AnimatedNumber value={Number(median)} className={HERO} />}
        <span className={UNIT}>stroops</span>
      </div>
      <p className={META}>{median ? `${stroopsToXlm(median)} XLM` : "Per operation"}</p>
      <div className="mt-auto flex h-10 gap-1.5">
        {spread.map((item, i) => (
          <Tooltip key={item.level} title={item.fee ? `${item.level}: ${Number(item.fee).toLocaleString("en-US")} stroops` : `${item.level}: unavailable`}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {/* The bar has its own box, so its percentage height is of the track, not of the column with its label. */}
              <div className="relative min-h-0 flex-1">
                <motion.span
                  className={`absolute inset-x-0 bottom-0 origin-bottom rounded-[4px] ${item.level === "p50" ? "bg-ios-purple" : "bg-ios-purple/35"}`}
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: entranceDelay(index) + i * 0.05, type: "spring", stiffness: 260, damping: 26 }}
                  style={{ height: `${item.fee ? Math.max(14, (Math.log10(Number(item.fee) + 1) / top) * 100) : 6}%` }}
                />
              </div>
              <span className="text-center text-[9px] leading-none text-tertiary">{item.level}</span>
            </div>
          </Tooltip>
        ))}
      </div>
    </Widget>
  );
}
