"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay } from "./_parts";
import { DotPill, SERIES_TINTS } from "./_assets-parts";

export interface SupplyLocation {
  label: string;
  /** Exact amount, already formatted with grouping; a dash when not reported. */
  amount: string;
  /** Share of the observed supply, 0 to 100; null when not reported. */
  share: number | null;
}

const R = 42,
  C = 2 * Math.PI * R;
const shareLabel = (value: number | null) => (value === null ? "—" : value > 0 && value < 0.01 ? "<0.01%" : `${value.toFixed(2)}%`);

/** Stellar · large. Where an asset's supply sits: a ring whose arcs draw in one after another, with each location's share and exact amount beside it. Hover a row to pick out its arc. */
export function AssetSupplyWidget({
  index,
  code,
  supply,
  locations,
  complete,
  className,
}: {
  index?: number;
  code: string;
  /** The observed supply in compact form, for the ring's centre. */
  supply: string;
  locations: SupplyLocation[];
  /** Whether the source reports the whole supply. */
  complete: boolean;
  className?: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const delay = entranceDelay(index);
  const lengths = locations.map((location) => (C * Math.max(0, location.share ?? 0)) / 100);
  // Each arc starts where the ones before it ended.
  const arcs = locations.map((location, i) => ({
    ...location,
    tint: SERIES_TINTS[i % SERIES_TINTS.length],
    length: lengths[i],
    offset: -lengths.slice(0, i).reduce((sum, length) => sum + length, 0),
  }));
  return (
    <Widget size="large" index={index} className={className}>
      <WidgetHeader
        icon={<DataPie20Filled />}
        tint="var(--ios-blue)"
        title={<h2>Where the supply lives</h2>}
        subtitle={`${complete ? "On-chain" : "Observed"} balances by location · ${code}`}
        extra={
          complete ? undefined : (
            <Tooltip title="Source coverage is incomplete. Shares describe the observed supply; they do not establish total or circulating supply.">
              <span tabIndex={0} className="inline-flex shrink-0 cursor-help rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ios-blue">
                <DotPill tint="var(--ios-yellow)">Partial coverage</DotPill>
              </span>
            </Tooltip>
          )
        }
      />
      {/* Its own container: a ring over the rows in the square (and on a phone, where the cell is the same square), beside two columns of rows in a wide strip. */}
      <div className="@container mt-3 flex min-h-0 flex-1 items-center">
        <div className="flex w-full min-w-0 items-center gap-x-5 gap-y-3 @max-[640px]:flex-col @min-[640px]:gap-x-10">
          <div className="relative size-[116px] shrink-0 @min-[640px]:size-[112px]">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
              <circle cx="50" cy="50" r={R} fill="none" strokeWidth="11" className="stroke-[var(--ant-color-fill-secondary)]" />
              {arcs.map((arc, i) =>
                arc.length > 0 ? (
                  <motion.circle
                    key={arc.label}
                    cx="50"
                    cy="50"
                    r={R}
                    fill="none"
                    strokeWidth="11"
                    stroke={arc.tint}
                    strokeDashoffset={arc.offset}
                    className={cn("transition-opacity duration-200", active && active !== arc.label && "opacity-30")}
                    initial={{ strokeDasharray: `0 ${C}` }}
                    animate={{ strokeDasharray: `${arc.length} ${C - arc.length}` }}
                    transition={{ delay: delay + i * 0.05, type: "spring", stiffness: 70, damping: 18 }}
                  />
                ) : null,
              )}
            </svg>
            <div className="absolute inset-0 grid place-content-center text-center leading-tight">
              <span className="text-[16px] font-semibold tracking-tight text-heading tabular">{supply}</span>
              <span className="text-[10px] text-tertiary">{complete ? "total" : "observed"}</span>
            </div>
          </div>
          <dl className="grid min-w-0 flex-1 grid-cols-1 gap-x-8 @max-[640px]:w-full @max-[640px]:flex-none @min-[640px]:grid-cols-2" onMouseLeave={() => setActive(null)}>
            {arcs.map((arc, i) => (
              <div
                key={arc.label}
                onMouseEnter={() => setActive(arc.label)}
                className={cn(
                  "flex min-w-0 flex-col border-split py-1 transition-opacity duration-200",
                  i > 0 && "border-t-[0.5px]",
                  i === 1 && "@min-[640px]:border-t-0",
                  active && active !== arc.label && "opacity-50",
                )}
              >
                <dt className="flex items-center gap-2 text-[13px] leading-5 text-heading">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: arc.tint }} />
                  <span className="min-w-0 flex-1 truncate font-medium">{arc.label}</span>
                  <span className="shrink-0 font-semibold tabular">{shareLabel(arc.share)}</span>
                </dt>
                <dd className="truncate pl-4 font-mono text-[11px] leading-4 text-tertiary tabular" title={`${arc.amount} ${code}`}>
                  {arc.amount} {code}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Widget>
  );
}
