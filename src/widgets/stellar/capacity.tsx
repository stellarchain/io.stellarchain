"use client";

import { Gauge20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META, OpenLink, Placeholder } from "./_parts";

/** Stellar · small. How full recent ledgers are, from the network's own fee statistics, as a track that fills with a spring; it warms as capacity runs out. */
export function CapacityWidget({ index }: { index?: number }) {
  const { fees, ledgers, error } = useStellar();
  const raw = fees?.ledger_capacity_usage;
  const usage = raw !== undefined && Number.isFinite(Number(raw)) ? Math.min(1, Math.max(0, Number(raw))) : null;
  const tint = usage === null ? "var(--ant-color-text-quaternary)" : usage >= 0.9 ? "var(--ios-red)" : usage >= 0.6 ? "var(--ios-orange)" : "var(--ios-mint)";
  const loading = !fees && !ledgers.length && !error;
  return (
    <Widget size="small" index={index} label="Ledger capacity">
      <WidgetHeader icon={<Gauge20Filled />} tint="var(--ios-mint)" title="Capacity" subtitle="Recent ledgers" extra={<OpenLink href="/ledgers" label="Open ledgers" />} />
      <div className="mt-2.5">
        {loading ? <Placeholder className="h-7 w-20" /> : usage === null ? <span className={HERO}>—</span> : <AnimatedNumber value={usage} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} />}
      </div>
      <p className={META}>{usage === null ? "Usage unavailable" : "of the ledger limit used"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="h-2 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
          <motion.div
            className="h-full origin-left rounded-full"
            style={{ background: tint }}
            initial={{ width: 0 }}
            animate={{ width: `${(usage ?? 0) * 100}%` }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
          />
        </div>
        <div className="flex justify-between text-[10px] leading-none text-tertiary tabular">
          <span>0</span>
          <span>{fees?.last_ledger_base_fee ? `base ${fees.last_ledger_base_fee} stroops` : "full"}</span>
        </div>
      </div>
    </Widget>
  );
}
