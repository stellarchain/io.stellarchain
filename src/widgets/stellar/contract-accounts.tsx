"use client";

import { People20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/** Stellar · small. Distinct accounts that called one contract in the period, beside its calls as two bars on a log scale, with the calls each account made on average. */
export function ContractAccountsWidget({ index, callers, calls, period }: { index?: number; callers: number | null; calls: number | null; period: string }) {
  const both = callers !== null && calls !== null && callers > 0 && calls > 0;
  const top = both ? Math.log10(Math.max(callers, calls) + 1) : 1;
  const bars = both
    ? [
        { label: "accounts", value: callers, tone: "bg-ios-teal" },
        { label: "calls", value: calls, tone: "bg-ios-orange/50" },
      ]
    : [];
  return (
    <Widget size="small" index={index} label={`Calling accounts, ${period}`}>
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Accounts" subtitle={period} />
      <div className="mt-2.5">{callers === null ? <span className={HERO}>—</span> : <AnimatedNumber value={callers} format={{ notation: callers >= 100000 ? "compact" : "standard", maximumFractionDigits: 1 }} className={HERO} />}</div>
      <p className={`${META} ${TIGHT_HIDE}`}>{both ? `≈ ${Math.round(calls / callers).toLocaleString("en-US")} calls each` : callers === null ? "Callers unavailable" : "Distinct observed submitters"}</p>
      <div className="mt-auto flex h-11 min-h-9 items-end gap-2">
        {bars.length ? (
          <>
            {bars.map((bar, i) => (
              <div key={bar.label} className="flex h-full min-w-0 flex-1 flex-col gap-1">
                {/* The bar's height is a share of this box, not of the column with its label. */}
                <div className="flex min-h-0 flex-1 items-end">
                  <motion.span
                    className={`block w-full origin-bottom rounded-[4px] ${bar.tone}`}
                    style={{ height: `${Math.max(14, (Math.log10(bar.value + 1) / top) * 100)}%` }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 260, damping: 26 }}
                  />
                </div>
                <span className="text-center text-[9px] leading-none text-tertiary">{bar.label}</span>
              </div>
            ))}
            <span className="self-end pb-px text-[9px] leading-none text-tertiary [writing-mode:vertical-rl]">log</span>
          </>
        ) : (
          <span className="mb-1 text-[10px] leading-none text-tertiary">Distinct observed submitters</span>
        )}
      </div>
    </Widget>
  );
}
