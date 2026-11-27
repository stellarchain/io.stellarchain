"use client";

import { DoorArrowRight20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { formatRichBalance, formatRichShare } from "@/lib/rich-list";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { COMPACT } from "./_accounts-parts";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";

const BARS = 20;

/** Stellar · small. The balance it takes to rank in the top 100, over the balances of ranks 1 to 100 as bars on a log scale; hover a bar for its rank and balance. */
export function RichlistEntryWidget({ index, rows, loading }: { index?: number; rows: { rank: number; balanceUnits: bigint; share: number | null }[]; loading: boolean }) {
  const entry = rows[99];
  // Every fifth rank from 1 to 96: twenty bars across the top hundred.
  const sample = rows.length >= 100 ? Array.from({ length: BARS }, (_, i) => rows[i * 5]) : [];
  const logs = sample.map((row) => Math.log10(Number(row.balanceUnits) / 1e7 + 1));
  const low = logs.length ? Math.min(...logs) : 0,
    span = logs.length ? Math.max(...logs) - low || 1 : 1;
  return (
    <Widget size="small" index={index} label="Balance needed to rank in the top 100">
      <WidgetHeader icon={<DoorArrowRight20Filled />} tint="var(--ios-indigo)" title="Top 100 entry" subtitle="Balance at rank 100" />
      <div className="mt-2.5 flex items-baseline gap-1" title={entry ? formatRichBalance(entry.balanceUnits) + " XLM" : undefined}>
        {entry ? <AnimatedNumber value={Number(entry.balanceUnits) / 1e7} format={COMPACT} className={HERO} /> : loading ? <Placeholder className="h-7 w-20" /> : <span className={HERO}>—</span>}
        <span className={UNIT}>XLM</span>
      </div>
      <p className={META}>{entry ? (entry.share === null ? "Supply share unavailable" : `${formatRichShare(entry.share)} of supply`) : loading ? "Loading the ranking…" : "Needs 100 ranked accounts"}</p>
      <div className="mt-auto flex h-10 items-end gap-[3px]">
        {sample.map((row, i) => (
          <Tooltip key={row.rank} title={`Rank ${row.rank}: ${formatRichBalance(row.balanceUnits)} XLM`}>
            <motion.span
              className="min-w-0 flex-1 origin-bottom rounded-full bg-ios-indigo"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: entranceDelay(index) + i * 0.015, type: "spring", stiffness: 260, damping: 26 }}
              style={{ height: `${14 + ((logs[i] - low) / span) * 86}%`, opacity: 0.4 + 0.6 * (1 - i / BARS) }}
            />
          </Tooltip>
        ))}
      </div>
    </Widget>
  );
}
