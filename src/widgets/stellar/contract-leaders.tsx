"use client";

import { Trophy20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { successTone, useContractNames, TIGHT_HIDE } from "./_contracts-parts";
import { entranceDelay, fraction, Placeholder, StatusPill, Track } from "./_parts";

export interface ContractLeader {
  id: string;
  /** The most-called function in the period, when the source reports it. */
  fn?: string | null;
  asset?: boolean;
  calls: number | null;
  /** Share of all calls in the period, 0 to 100, when it can be derived. */
  share: number | null;
  success: number | null;
}

const ROWS = 6;

/** Stellar · large. The most-called contracts for the selected period: rank, identity and top function, a share-of-calls track, the call count and a success pill. Rows rise in order and open the contract. */
export function ContractLeadersWidget({
  index,
  leaders,
  loading,
  unavailable,
  period,
  partial,
}: {
  index?: number;
  leaders: ContractLeader[];
  loading: boolean;
  unavailable?: boolean;
  /** How the period reads in the header, for example "Rolling 24h". */
  period: string;
  partial?: boolean;
}) {
  const name = useContractNames();
  const rows = leaders.slice(0, ROWS);
  return (
    <Widget size="large" index={index} label="Most used contracts">
      <WidgetHeader
        icon={<Trophy20Filled />}
        tint="var(--ios-purple)"
        title="Most used"
        subtitle={`${period} · by observed calls`}
        extra={
          partial ? (
            <StatusPill tone="yellow">Partial</StatusPill>
          ) : (
            <StatusPill tone="green" live>
              Live
            </StatusPill>
          )
        }
      />
      {loading ? (
        <div className="mt-2 flex flex-1 flex-col justify-around">
          {Array.from({ length: ROWS }, (_, i) => (
            <Placeholder key={i} className={cn("h-7 w-full", i > 3 && TIGHT_HIDE)} />
          ))}
        </div>
      ) : rows.length ? (
        <ol className="mt-1.5 flex min-h-0 flex-1 flex-col justify-around">
          {rows.map((row, i) => {
            const label = name(row.id);
            return (
              <motion.li
                key={row.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 300, damping: 34 }}
                className={cn(i > 0 && "border-t-[0.5px] border-split", i > 3 && TIGHT_HIDE)}
              >
                <Link
                  href={"/contracts/" + row.id}
                  prefetch={false}
                  title={row.id}
                  className="-mx-2 flex h-[46px] items-center gap-2.5 rounded-[10px] px-2 outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue"
                >
                  <span className="w-3.5 shrink-0 text-center text-[11px] text-tertiary tabular">{i + 1}</span>
                  <AccountIdenticon id={row.id} size="sm" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className={cn("block truncate text-[13px] font-semibold text-heading", !label.labelled && "font-mono text-[12px]")}>{label.name}</span>
                    <span className="block truncate font-mono text-[10px] text-tertiary">{row.fn ? row.fn + "()" : row.asset ? "Asset contract" : "WASM contract"}</span>
                  </span>
                  <span className="hidden w-[56px] shrink-0 xs:block">
                    <Track share={fraction(row.share)} tint="var(--ios-purple)" index={index} order={i} className="h-1.5" />
                  </span>
                  <span className="w-[52px] shrink-0 text-right text-[13px] font-semibold text-heading">
                    {row.calls === null ? "—" : <AnimatedNumber value={row.calls} format={{ notation: "compact", maximumFractionDigits: 1 }} />}
                  </span>
                  <span className={cn("w-[46px] shrink-0 rounded-full py-px text-center text-[11px] font-semibold tabular", successTone(row.success))}>
                    {row.success === null ? "—" : row.success.toFixed(row.success >= 99.95 ? 0 : 1) + "%"}
                  </span>
                </Link>
              </motion.li>
            );
          })}
        </ol>
      ) : (
        <p className="m-auto max-w-[24ch] text-center text-[12px] text-tertiary">{unavailable ? "The leaderboard is unavailable right now." : "No contracts match this view."}</p>
      )}
    </Widget>
  );
}
