"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, Placeholder, Spark, UNIT } from "./_parts";
import type { LedgerWindowPoint } from "./ledger-window";

/** Stellar · small. Mean applied operations per ledger in the live window, with rolling digits over a line of each ledger's count. */
export function LedgerOpsWidget({ index, data, loading }: { index?: number; data: LedgerWindowPoint[]; loading: boolean }) {
  const mean = data.length ? data.reduce((sum, point) => sum + point.operations, 0) / data.length : null;
  return (
    <Widget size="small" index={index} label="Operations per ledger">
      <WidgetHeader icon={<Flash20Filled />} tint="var(--ios-indigo)" title="Ops per ledger" subtitle={`Last ${data.length || "…"} closes`} />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-20" /> : mean === null ? <span className={HERO}>—</span> : <AnimatedNumber value={mean} format={{ maximumFractionDigits: 0 }} className={HERO} />}
        <span className={UNIT}>ops</span>
      </div>
      <Spark values={data.map((point) => point.operations)} tint="var(--ios-indigo)" index={index} height={76} />
    </Widget>
  );
}
