"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { overviewLedgerWindow } from "@/lib/overview-model";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, META, OpenLink } from "./_parts";

const R = 40;
// A half ring: the arc is half the circle's circumference.
const ARC = Math.PI * R;

/** Stellar · small. The share of transactions that succeeded in the live window, on a half gauge that fills with a spring. */
export function SuccessRateWidget({ index }: { index?: number }) {
  const { ledgers } = useStellar();
  const model = useMemo(() => overviewLedgerWindow(ledgers), [ledgers]);
  const failed = model.points.reduce((sum, point) => sum + point.failed, 0);
  const total = model.points.reduce((sum, point) => sum + point.total, 0);
  const rate = model.successRate;
  const tint = rate === null ? "var(--ant-color-text-quaternary)" : rate >= 85 ? "var(--ios-green)" : rate >= 65 ? "var(--ios-orange)" : "var(--ios-red)";
  return (
    <Widget size="small" index={index} label="Execution success rate">
      <WidgetHeader
        icon={<CheckmarkCircle20Filled />}
        tint="var(--ios-green)"
        title="Success rate"
        subtitle={`Last ${model.points.length || "…"} ledgers`}
        extra={<OpenLink href="/transactions?result=failed" label="Open failed transactions" />}
      />
      <div className="relative mx-auto mt-auto h-[58px] w-[104px]">
        <svg viewBox="0 0 100 56" className="absolute inset-0 size-full overflow-visible" aria-hidden>
          <path d={`M10 50 A${R} ${R} 0 0 1 90 50`} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-fill-secondary" />
          <motion.path
            d={`M10 50 A${R} ${R} 0 0 1 90 50`}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            stroke={tint}
            strokeDasharray={ARC}
            initial={{ strokeDashoffset: ARC }}
            animate={{ strokeDashoffset: ARC * (1 - (rate ?? 0) / 100) }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
          />
        </svg>
        <span className="absolute inset-x-0 bottom-0 text-center text-[22px] leading-none font-semibold tracking-tight text-heading">
          {rate === null ? "—" : <AnimatedNumber value={rate / 100} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}
        </span>
      </div>
      <p className={`${META} mt-auto text-center`}>{total ? `${number(failed)} failed of ${number(total)}` : "Waiting for ledgers"}</p>
    </Widget>
  );
}
