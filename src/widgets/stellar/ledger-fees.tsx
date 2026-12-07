"use client";

import { Money20Filled } from "@fluentui/react-icons";
import type { Horizon } from "@stellar/stellar-sdk";
import type { FeeStatsAsOf } from "@/lib/fee-market";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder, Track } from "./_parts";

/** The fee statistics the network reports for its most recent ledgers. */
export type LedgerFeeStats = Pick<Horizon.HorizonApi.FeeStatsResponse, "last_ledger" | "fee_charged">;

/** Stellar · large. Charged fees over the last five ledgers: how much of the ledgers' capacity was used, as a track, and the fee percentiles as bars with their exact stroop values. A reading that is no longer current names the time it was read in place of its ledger. */
export function LedgerFeesWidget({ index, fees, capacity, asOf }: { index?: number; fees: LedgerFeeStats | null; /** Capacity used as a percentage, or null when the source value is not a number. */ capacity: number | null; /** Set when the reading is not current: the time it was read. */ asOf?: FeeStatsAsOf | null }) {
  const rows: [string, string][] = fees ? (["min", "p10", "p50", "p90", "p99", "max"] as const).map((key) => [key === "min" ? "Min" : key === "max" ? "Max" : key, String(fees.fee_charged[key])]) : [];
  // Only the relative graphic uses floating point. Displayed stroops stay exact.
  const values = rows.map(([, value]) => (/^\d+$/.test(value) && Number.isFinite(Number(value)) ? Number(value) : null));
  const top = Math.log10(Math.max(...values.filter((value): value is number => value !== null), 1) + 1) || 1;
  const median = fees && /^\d+$/.test(String(fees.fee_charged.p50)) ? String(fees.fee_charged.p50) : null;
  const tint = capacity === null ? "var(--ant-color-text-quaternary)" : capacity >= 90 ? "var(--ios-red)" : capacity >= 60 ? "var(--ios-orange)" : "var(--ios-mint)";
  return (
    <Widget size="large" index={index}>
      <WidgetHeader
        icon={<Money20Filled />}
        tint="var(--ios-pink)"
        title={<h2>Fees</h2>}
        subtitle="Charged fees, in stroops · last 5 ledgers"
      />
      {!fees ? (
        <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3" role="status" aria-label="Loading fee statistics">
          <Placeholder className="h-9 w-40" />
          <Placeholder className="min-h-0 w-full flex-1 rounded-xl" />
        </div>
      ) : (
        <div className="mt-3 flex min-h-0 flex-1 flex-col">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] leading-[14px] text-tertiary">Median fee charged</p>
              <div className="mt-1 flex items-baseline gap-1.5">
                {median === null ? (
                  <span className="text-[28px] leading-none font-semibold tracking-tight text-heading">—</span>
                ) : (
                  <AnimatedNumber value={Number(median)} className="text-[28px] leading-none font-semibold tracking-tight text-heading" />
                )}
                <span className="text-[12px] text-tertiary">stroops</span>
              </div>
            </div>
            <span className="shrink-0 pb-0.5 text-[11px] text-tertiary tabular" title={asOf?.detail}>{asOf ? `As of ${asOf.time}` : `through #${number(Number(fees.last_ledger))}`}</span>
          </div>
          <div className="mt-3.5 flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="text-secondary">Capacity used</span>
              <span className="font-semibold text-heading tabular">{capacity !== null ? `${capacity.toFixed(1)}%` : "—"}</span>
            </div>
            {capacity !== null ? (
              <Track
                share={capacity / 100}
                tint={tint}
                index={index}
                label="Ledger capacity used"
                valueText={`${capacity.toFixed(1)}% averaged over ${asOf ? `5 ledgers, as of ${asOf.time}` : "the last 5 ledgers"}`}
              />
            ) : (
              <p className="text-[11px] text-tertiary">Capacity unavailable</p>
            )}
          </div>
          <dl className="mt-3.5 flex min-h-0 flex-1 flex-col justify-between border-t-[0.5px] border-split pt-3" aria-label="Charged fee percentiles">
            {rows.map(([label, value], i) => (
              <div key={label} className="grid grid-cols-[2.25rem_minmax(0,1fr)_max-content] items-center gap-3 text-[12px]">
                <dt className="text-tertiary">{label}</dt>
                <Track share={values[i] === null ? null : Math.max(0.03, Math.log10(values[i]! + 1) / top)} tint={label === "p50" ? "var(--ios-pink)" : "color-mix(in oklab, var(--ios-pink) 45%, transparent)"} index={index} order={i} />
                <dd className="text-right font-mono font-medium text-heading tabular">{values[i] !== null ? BigInt(value).toLocaleString("en-GB") : "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Widget>
  );
}
