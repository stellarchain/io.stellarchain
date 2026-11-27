"use client";

import { TopSpeed20Filled } from "@fluentui/react-icons";
import type { ContractDay } from "@/lib/contract-analytics";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, Spark, UNIT } from "./_parts";

const bytes = (value: number | null) => (value === null ? "—" : value >= 1048576 ? (value / 1048576).toFixed(1) + " MB" : value >= 1024 ? (value / 1024).toFixed(1) + " KB" : value.toLocaleString("en-US") + " B");

/** Stellar · medium. What a successful call costs to run: the median CPU instructions on the latest measured day with the ledger bytes it reads and writes, over the month's instruction line. Medians, not fees. */
export function ContractFootprintWidget({ index, days, loading }: { index?: number; days: ContractDay[]; loading: boolean }) {
  const measured = days.filter((day) => day.instructions !== null);
  const latest = measured.at(-1);
  return (
    <Widget size="medium" index={index} label="Execution footprint per successful call">
      <WidgetHeader icon={<TopSpeed20Filled />} tint="var(--ios-mint)" title="Execution footprint" subtitle="Median per successful call" />
      <div className="mt-2.5 flex items-end justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-1.5">
          {loading ? <Placeholder className="h-7 w-20" /> : latest ? <AnimatedNumber value={latest.instructions!} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} /> : <span className={HERO}>—</span>}
          <span className={UNIT}>CPU instr.</span>
        </div>
        <dl className="flex shrink-0 gap-3 text-right text-[11px] leading-tight">
          <div>
            <dt className="text-tertiary">Read</dt>
            <dd className="font-semibold text-heading tabular">{bytes(latest?.read_bytes ?? null)}</dd>
          </div>
          <div>
            <dt className="text-tertiary">Write</dt>
            <dd className="font-semibold text-heading tabular">{bytes(latest?.write_bytes ?? null)}</dd>
          </div>
        </dl>
      </div>
      <p className={META}>{loading ? "Loading daily history…" : latest ? "Instructions are not fees" : "No resource medians in this range"}</p>
      <Spark values={days.map((day) => day.instructions)} tint="var(--ios-mint)" index={index} height={56} />
    </Widget>
  );
}
