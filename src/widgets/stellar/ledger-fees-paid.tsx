"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { number, stroopsToXlm } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, META, Placeholder, StatusPill } from "./_parts";

/** Charged fees among the ledger's transactions, in stroops, as exact integer strings. */
export interface LedgerFeeSpread {
  min: string;
  p50: string;
  p90: string;
  max: string;
}

/** Stellar · medium. Every fee the ledger's transactions were charged, summed to an exact XLM figure, beside the lowest, median, 90th-percentile and highest charged fee as bars on a logarithmic scale. Says so when only part of the transactions could be summed. */
export function LedgerFeesPaidWidget({
  index,
  stroops,
  records,
  expected,
  complete,
  loading,
  failed,
  spread,
}: {
  index?: number;
  /** The summed charged fees in stroops; null while loading or when unavailable. */
  stroops: string | null;
  records: number;
  expected: number;
  complete: boolean;
  loading: boolean;
  failed: boolean;
  spread: LedgerFeeSpread | null;
}) {
  const rows = spread
    ? ([
        ["Min", spread.min],
        ["p50", spread.p50],
        ["p90", spread.p90],
        ["Max", spread.max],
      ] as const)
    : [];
  // Floating point is for the bar lengths only; the labels stay exact.
  const top = Math.log10(Math.max(1, ...rows.map(([, value]) => Number(value))) + 1) || 1;
  return (
    <Widget size="medium" index={index} label="Fees paid">
      <WidgetHeader
        icon={<Money20Filled />}
        tint="var(--ios-purple)"
        title="Fees paid"
        subtitle="Charged to every included transaction"
        extra={stroops !== null ? <StatusPill tone={complete ? "green" : "yellow"}>{complete ? "Reconciled" : "Partial"}</StatusPill> : undefined}
      />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-5">
        <div className="min-w-0 shrink-0 basis-[42%] @max-[419px]:basis-[46%]">
          <div className="flex items-baseline gap-1.5">
            {loading ? <Placeholder className="h-7 w-24" /> : <span className="min-w-0 truncate text-[22px] leading-7 font-semibold tracking-tight text-heading tabular @max-[419px]:text-[17px]">{stroops === null ? "—" : stroopsToXlm(stroops)}</span>}
            <span className="text-[12px] font-medium text-tertiary">XLM</span>
          </div>
          <p className={cn(META, "whitespace-normal")}>
            {loading ? "Summing charged fees…" : stroops === null ? (failed ? "Unavailable from transaction records" : "No transaction records") : complete ? `All ${number(records)} transactions` : `${number(records)} of ${number(expected)} transactions`}
          </p>
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-end gap-[7px]" aria-label="Charged fee spread, in stroops">
          {loading
            ? [0, 1, 2, 3].map((i) => <Placeholder key={i} className="h-3.5 w-full" />)
            : rows.map(([label, value], i) => (
                <div key={label} className="grid grid-cols-[1.75rem_minmax(0,1fr)_max-content] items-center gap-2 text-[11px] leading-none">
                  <dt className="text-tertiary">{label}</dt>
                  <div className="h-1.5 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: label === "p50" ? "var(--ios-purple)" : "color-mix(in oklab, var(--ios-purple) 45%, transparent)" }}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(3, (Math.log10(Number(value) + 1) / top) * 100)}%` }}
                      transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 90, damping: 20 }}
                    />
                  </div>
                  <dd className="text-right font-mono font-medium text-heading tabular" title={`${value} stroops`}>
                    {BigInt(value).toLocaleString("en-GB")}
                  </dd>
                </div>
              ))}
          {!loading && !rows.length && <p className="text-[11px] leading-4 text-tertiary">The spread of charged fees needs the ledger&apos;s transaction records.</p>}
        </dl>
      </div>
    </Widget>
  );
}
