"use client";

import { Flowchart20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ActiveAccount } from "@/lib/record-filters";
import { shorten } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";

const BARS = 24;

/** Stellar · small. The operations the live window's accounts submitted, over one bar per account on a log scale, heaviest first; hover a bar for the account and its count. */
export function AccountLiveOperationsWidget({ index, sources, loading }: { index?: number; sources: ActiveAccount[]; loading: boolean }) {
  const total = sources.reduce((sum, source) => sum + source.operations, 0);
  const bars = [...sources].sort((a, b) => b.operations - a.operations).slice(0, BARS);
  const top = Math.log10((bars[0]?.operations ?? 1) + 1);
  return (
    <Widget size="small" index={index} label="Operations submitted in the live window">
      <WidgetHeader icon={<Flowchart20Filled />} tint="var(--ios-teal)" title="Operations" subtitle="Submitted by them" />
      <div className="mt-2.5 flex items-baseline gap-1">
        {sources.length ? <AnimatedNumber value={total} className={HERO} /> : loading ? <Placeholder className="h-7 w-12" /> : <span className={HERO}>—</span>}
        <span className={UNIT}>ops</span>
      </div>
      <p className={META}>{sources.length ? `${(total / sources.length).toLocaleString("en-US", { maximumFractionDigits: 1 })} per account` : loading ? "Waiting for the stream…" : "Live window unavailable"}</p>
      <div className="mt-auto flex h-10 items-end gap-[3px]">
        {bars.map((source, i) => {
          const level = top > 0 ? Math.log10(source.operations + 1) / top : 0;
          return (
            <Tooltip key={i} title={`${shorten(source.id, 4)}: ${source.operations} operation${source.operations === 1 ? "" : "s"}`}>
              <motion.span
                className="min-w-0 flex-1 origin-bottom rounded-full bg-ios-teal transition-[height,opacity] duration-mid"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: entranceDelay(index) + i * 0.015, type: "spring", stiffness: 260, damping: 26 }}
                style={{ height: `${14 + level * 86}%`, opacity: 0.45 + 0.55 * level }}
              />
            </Tooltip>
          );
        })}
      </div>
    </Widget>
  );
}
