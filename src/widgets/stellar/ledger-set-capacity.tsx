"use client";

import { Gauge20Filled } from "@fluentui/react-icons";
import type { LedgerCapacity } from "@/lib/ledger-capacity";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META } from "./_parts";
import { CellStrip } from "./_records-parts";

/** Stellar · small. How full the ledger's transaction set was against the reported limit, as a percentage over a strip of cells that fill one by one; red from 90%, orange from 60%. */
export function LedgerSetCapacityWidget({ index, capacity, protocol }: { index?: number; /** Null when the ledger does not report a usable limit. */ capacity: LedgerCapacity | null; protocol: number }) {
  const tint = !capacity ? "var(--ant-color-text-quaternary)" : capacity.percent >= 90 ? "var(--ios-red)" : capacity.percent >= 60 ? "var(--ios-orange)" : "var(--ios-mint)";
  return (
    <Widget size="small" index={index} label="Transaction-set capacity">
      <WidgetHeader icon={<Gauge20Filled />} tint="var(--ios-mint)" title="Capacity" subtitle={protocol >= 20 ? "vs classic limit" : "of reported limit"} />
      <div className="mt-2.5 flex items-baseline gap-1">
        {/* A percentage reads "66.2%" like every other rate on the boards. */}
        {capacity ? <AnimatedNumber value={capacity.percent / 100} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} className={HERO} /> : <span className={HERO}>—</span>}
      </div>
      <p className={META}>{capacity ? `${number(capacity.used)} of ${number(capacity.limit)} ${capacity.unit}` : "Capacity unavailable"}</p>
      <CellStrip value={capacity ? capacity.barValue / 100 : null} tint={tint} cells={20} index={index} className="mt-auto" />
    </Widget>
  );
}
