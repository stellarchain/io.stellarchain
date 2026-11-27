"use client";

import { People20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { shorten } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/** Stellar · small. Distinct accounts behind the loaded calls, over bars of the busiest submitters; hover a bar for the account. */
export function ContractCallSubmittersWidget({ index, calls, callers }: { index?: number; calls: { source_account: string }[]; callers: number }) {
  const counts = new Map<string, number>();
  for (const call of calls) if (call.source_account) counts.set(call.source_account, (counts.get(call.source_account) ?? 0) + 1);
  const bars = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const max = Math.max(1, ...bars.map(([, count]) => count));
  return (
    <Widget size="small" index={index} label="Submitters of the loaded calls">
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Submitters" subtitle="Loaded calls" />
      <div className="mt-2.5">{calls.length ? <AnimatedNumber value={callers} className={HERO} /> : <span className={HERO}>—</span>}</div>
      <p className={`${META} ${TIGHT_HIDE}`}>{calls.length ? "Distinct accounts" : "No loaded calls"}</p>
      <div className="mt-auto flex h-9 shrink-0 items-end gap-1">
        {bars.map(([account, count], i) => (
          <Tooltip key={account} title={`${shorten(account, 4)}: ${count} loaded ${count === 1 ? "call" : "calls"}`}>
            <div className="flex h-full min-w-0 flex-1 items-end">
              <motion.span
                className={`block w-full origin-bottom rounded-[3px] ${i === 0 ? "bg-ios-teal" : "bg-ios-teal/40"}`}
                style={{ height: `${Math.max(12, (count / max) * 100)}%` }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: entranceDelay(index) + i * 0.03, type: "spring", stiffness: 260, damping: 26 }}
              />
            </div>
          </Tooltip>
        ))}
      </div>
    </Widget>
  );
}
