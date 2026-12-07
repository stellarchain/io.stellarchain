"use client";

import { Stack20Filled } from "@fluentui/react-icons";
import { formatExactCount } from "@/lib/analytics-aggregates";
import { Track } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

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
      <Track share={value === null ? null : value / scale} tint={tint} index={(index ?? 0) + step} className="h-1.5" />
    </div>
  );
  return (
    <FigureTile
      index={index}
      label="Operations per transaction"
      icon={<Stack20Filled />}
      tint="var(--ios-teal)"
      title="Ops per tx"
      subtitle="Includes failed attempts"
      figure={reading(ratio === null ? null : Number(ratio), loading, transactions === "0" ? "No transactions in the period" : "Period totals unavailable")}
      format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      unit="ops"
    >
      <div className="mt-auto flex flex-col gap-2">
        {row("Operations", ops, operations, "var(--ios-teal)", 0)}
        {row("Transactions", txs, transactions, "var(--ios-blue)", 1)}
      </div>
    </FigureTile>
  );
}
