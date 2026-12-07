"use client";

import { Gauge20Filled } from "@fluentui/react-icons";
import { useStellar } from "@/components/explorer/stellar-provider";
import { feeStatsAsOf, readFeeCapacityUsage } from "@/lib/fee-market";
import { OpenLink, Track } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/**
 * Stellar · small. How full recent ledgers are, from the network's own fee
 * statistics, as a track that fills with a spring; it warms as capacity runs
 * out. A reading that a refresh failed to replace is kept, and shown with the
 * time it was read.
 */
export function CapacityWidget({ index }: { index?: number }) {
  const { fees, feesAt, feesFailed, now, ledgers, error } = useStellar();
  const asOf = feeStatsAsOf({ readAt: feesAt, failed: feesFailed, now });
  const usage = readFeeCapacityUsage(fees?.ledger_capacity_usage);
  const tint = usage === null ? "var(--ant-color-text-quaternary)" : usage >= 0.9 ? "var(--ios-red)" : usage >= 0.6 ? "var(--ios-orange)" : "var(--ios-mint)";
  const loading = !fees && !ledgers.length && !error;
  return (
    <FigureTile
      index={index}
      label="Ledger capacity"
      icon={<Gauge20Filled />}
      tint="var(--ios-mint)"
      title="Capacity"
      subtitle="Recent ledgers"
      extra={<OpenLink href="/ledgers" label="Open ledgers" />}
      figure={reading(usage, loading, "Usage unavailable")}
      format={{ style: "percent", maximumFractionDigits: 0 }}
      note={<span title={asOf?.detail}>{asOf ? `As of ${asOf.time}` : "of the ledger limit used"}</span>}
    >
      <div className="mt-auto flex flex-col gap-1.5">
        <Track share={usage} tint={tint} index={index} />
        <div className="flex justify-between text-[10px] leading-none text-tertiary tabular">
          <span>0</span>
          <span>{fees?.last_ledger_base_fee ? `base ${fees.last_ledger_base_fee} stroops` : "full"}</span>
        </div>
      </div>
    </FigureTile>
  );
}
