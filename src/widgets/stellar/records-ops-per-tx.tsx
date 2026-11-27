"use client";

import { Stack20Filled } from "@fluentui/react-icons";
import { formatExactCount } from "@/lib/analytics-aggregates";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, Placeholder, UNIT } from "./_parts";
import { Track } from "./_records-parts";

/** Stellar · small. Operations per transaction for the period, with the two exact totals as tracks on one scale so the ratio is visible. */
export function RecordsOpsPerTxWidget({ index, ratio, operations, transactions, loading }: { index?: number; ratio: string | null; operations?: string | null; transactions?: string | null; loading: boolean }) {
  const ops = operations == null ? null : Number(operations),
    txs = transactions == null ? null : Number(transactions);
  const scale = Math.max(1, ops ?? 0, txs ?? 0);
  const row = (label: string, value: number | null, exact: string | null | undefined, tint: string, step: number) => (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-[11px] leading-none text-tertiary tabular">
        <span>{label}</span>
        <span title={exact ? formatExactCount(exact) : undefined}>{value === null ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)}</span>
      </div>
      <Track value={value === null ? null : value / scale} tint={tint} index={(index ?? 0) + step} className="h-1.5" />
    </div>
  );
  return (
    <Widget size="small" index={index} label="Operations per transaction">
      <WidgetHeader icon={<Stack20Filled />} tint="var(--ios-teal)" title="Ops per tx" subtitle="Includes failed attempts" />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-16" /> : ratio === null ? <span className={HERO}>—</span> : <AnimatedNumber value={Number(ratio)} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} className={HERO} />}
        <span className={UNIT}>ops</span>
      </div>
      <div className="mt-auto flex flex-col gap-2">
        {row("Operations", ops, operations, "var(--ios-teal)", 0)}
        {row("Transactions", txs, transactions, "var(--ios-blue)", 1)}
      </div>
    </Widget>
  );
}
