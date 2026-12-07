"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { feeStatsAsOf } from "@/lib/fee-market";
import { stroopsToXlm } from "@/lib/stellar-model";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, OpenLink } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

const LEVELS = ["p10", "p50", "p90", "p99"] as const;

/**
 * Stellar · small. The median fee charged per operation, with the p10 to p99
 * spread as bars on a log scale; hover a bar for its exact figure. A reading
 * that a refresh failed to replace is kept, and shown with the time it was read.
 */
export function MedianFeeWidget({ index }: { index?: number }) {
  const { fees, feesAt, feesFailed, now, ledgers, error } = useStellar();
  const asOf = feeStatsAsOf({ readAt: feesAt, failed: feesFailed, now });
  const charged = fees?.fee_charged as Record<string, string> | undefined;
  const value = (level: string) => (charged && /^\d+$/.test(charged[level] ?? "") ? charged[level] : null);
  const median = value("p50");
  const spread = LEVELS.map((level) => ({ level, fee: value(level) }));
  const top = Math.log10(Math.max(100, ...spread.map((item) => Number(item.fee ?? 0))) + 1);
  const loading = !fees && !ledgers.length && !error;
  return (
    <FigureTile
      index={index}
      label="Median fee"
      icon={<Money20Filled />}
      tint="var(--ios-pink)"
      title="Median fee"
      subtitle="Per operation"
      extra={<OpenLink href="/analytics?metric=fees/p50&section=performance" label="Open fee analytics" />}
      figure={reading(median === null ? null : Number(median), loading, "Fee statistics unavailable")}
      unit="stroops"
      note={<span title={asOf?.detail}>{asOf ? `As of ${asOf.time}` : median ? `${stroopsToXlm(median)} XLM` : "Per operation"}</span>}
    >
      <div className="mt-auto flex h-10 gap-1.5">
        {spread.map((item, i) => (
          <Tooltip key={item.level} title={item.fee ? `${item.level}: ${Number(item.fee).toLocaleString("en-US")} stroops` : `${item.level}: unavailable`}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {/* The bar has its own box, so its percentage height is of the track, not of the column with its label. */}
              <div className="relative min-h-0 flex-1">
                <motion.span
                  className={`absolute inset-x-0 bottom-0 origin-bottom rounded-[4px] ${item.level === "p50" ? "bg-ios-pink" : "bg-ios-pink/35"}`}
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
    </FigureTile>
  );
}
