"use client";

import { DeveloperBoard20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, META, UNIT } from "./_parts";
import { Dot, HalfGauge, SegmentBar } from "./_records-parts";

export interface TxResourceBudget {
  instructions: number;
  readBytes: number;
  writeBytes: number;
  readOnlyEntries: number;
  readWriteEntries: number;
}

const bytes = (value: number) => (value >= 1024 ? `${(value / 1024).toFixed(value >= 10240 ? 0 : 1)} KB` : `${number(value)} B`);

/** Stellar · large. The Soroban budget the transaction declared: its instruction limit as the figure, how much of the resource fee bid was charged as a half gauge, read against written bytes as bars on one scale, and the ledger footprint parted into read-only and read/write entries. */
export function TxResourcesWidget({
  index,
  budget,
  bid,
  feeUsed,
}: {
  index?: number;
  budget: TxResourceBudget;
  /** The resource fee bid in XLM, as an exact decimal string; null when it is not an integer of stroops. */
  bid: string | null;
  /** Share of the resource fee bid that was charged, 0 to 1; null when execution metadata did not return it. */
  feeUsed: number | null;
}) {
  const io = Math.max(1, budget.readBytes, budget.writeBytes);
  const entries = budget.readOnlyEntries + budget.readWriteEntries;
  const delay = entranceDelay(index);
  return (
    <Widget size="large" index={index} label="Soroban resources">
      <WidgetHeader
        icon={<DeveloperBoard20Filled />}
        tint="var(--ios-purple)"
        title={
          <h2 id="resources" className="scroll-mt-28">
            Soroban resources
          </h2>
        }
        subtitle="Declared budgets and resource fee bid"
      />
      <div className="mt-1 flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] leading-[14px] text-tertiary">Instruction limit</p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <AnimatedNumber value={budget.instructions} format={{ notation: "compact", maximumFractionDigits: 2 }} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
              <span className={UNIT}>instr</span>
            </div>
            <p className={META}>{number(budget.instructions)} exact</p>
          </div>
          <div className="shrink-0 text-center">
            <HalfGauge value={feeUsed} tint="var(--ios-purple)" index={index} className="h-[52px] w-[92px]">
              <span className="text-[18px]">{feeUsed === null ? "–" : <AnimatedNumber value={feeUsed} format={{ style: "percent", maximumFractionDigits: 0 }} />}</span>
            </HalfGauge>
            <p className="mt-1.5 text-[11px] leading-none text-tertiary">{feeUsed === null ? "charges not returned" : "of the bid charged"}</p>
            <p className="mt-1 text-[11px] leading-none font-medium text-secondary tabular">{bid === null ? "Bid unavailable" : `${bid} XLM bid`}</p>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-2.5 border-t-[0.5px] border-split">
          <div className="flex items-baseline justify-between gap-3 text-[12px]">
            <span className="text-tertiary">Ledger I/O</span>
            <span className="font-medium text-heading tabular">{bytes(budget.readBytes + budget.writeBytes)}</span>
          </div>
          {(
            [
              ["Read", budget.readBytes, "var(--ios-teal)"],
              ["Written", budget.writeBytes, "var(--ios-orange)"],
            ] as const
          ).map(([label, value, tint], i) => (
            <div key={label} className="grid grid-cols-[3.25rem_minmax(0,1fr)_4.5rem] items-center gap-2.5 text-[12px]">
              <span className="text-secondary">{label}</span>
              <div className="h-2 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
                <motion.div className="h-full rounded-full" style={{ background: tint }} initial={{ width: 0 }} animate={{ width: `${value ? Math.max(2, (value / io) * 100) : 0}%` }} transition={{ delay: delay + i * 0.08, type: "spring", stiffness: 90, damping: 20 }} />
              </div>
              <span className="text-right font-medium text-heading tabular" title={`${number(value)} bytes`}>
                {bytes(value)}
              </span>
            </div>
          ))}
        </div>
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-2.5 border-t-[0.5px] border-split">
          <div className="flex items-baseline justify-between gap-3 text-[12px]">
            <span className="text-tertiary">Ledger footprint</span>
            <span className="font-medium text-heading tabular">
              {number(entries)} {entries === 1 ? "entry" : "entries"}
            </span>
          </div>
          <SegmentBar
            index={index}
            className="h-2.5"
            segments={[
              { id: "ro", label: "Read-only", value: budget.readOnlyEntries, tint: "var(--ios-teal)" },
              { id: "rw", label: "Read/write", value: budget.readWriteEntries, tint: "var(--ios-orange)" },
            ]}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] leading-none text-secondary tabular">
            <span className="inline-flex items-center gap-1.5">
              <Dot tint="var(--ios-teal)" />
              {number(budget.readOnlyEntries)} read-only
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dot tint="var(--ios-orange)" />
              {number(budget.readWriteEntries)} read/write
            </span>
          </div>
        </div>
      </div>
    </Widget>
  );
}
