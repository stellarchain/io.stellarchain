"use client";

import type { ReactNode } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder, Spark } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/**
 * Stellar · small. One network-wide contract measure for the selected period:
 * its figure, the change against the period before, and the daily series as a
 * line. Pressing the cell puts this measure on the page's chart.
 */
export function ContractNetworkMetricWidget({
  index,
  icon,
  tint,
  title,
  name,
  definition,
  value,
  exact,
  percent = false,
  change,
  changeUnit = "%",
  note,
  series,
  loading,
  selected,
  selectedClassName,
  onSelect,
  controls,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  title: string;
  /** The measure's full name, for the control and the cell's label. */
  name: string;
  /** What the measure counts; the control's description. */
  definition: string;
  value: number | null;
  exact?: string | null;
  /** The value is already a percentage. */
  percent?: boolean;
  /** Change against the previous period; null when there is none to compare. */
  change: number | null;
  changeUnit?: "%" | " pp";
  /** Said instead of the change when there is none. */
  note: string;
  series: (number | null)[];
  loading: boolean;
  selected: boolean;
  /** The surface's ring while this measure is on the chart, in the measure's colour. */
  selectedClassName: string;
  onSelect: () => void;
  /** Id of the chart this cell drives. */
  controls: string;
}) {
  const changeText = change === null ? null : (change > 0 ? "+" : "") + change.toFixed(change > -10 && change < 10 ? 2 : 1) + changeUnit;
  return (
    <Widget size="small" index={index} label={name} pressable surfaceClassName={selected ? selectedClassName : undefined}>
      <WidgetHeader
        icon={icon}
        tint={tint}
        title={title}
        subtitle={
          <>
            <span className={TIGHT_HIDE}>{selected ? "On the chart" : "Show on chart"}</span>
            {/* On the smallest phones the change moves up here; the pill beside the figure has no room. */}
            <span className="hidden tabular @max-[340px]:inline">{changeText ?? (selected ? "On the chart" : "Show on chart")}</span>
          </>
        }
      />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5" title={exact ?? undefined}>
        {loading ? (
          <Placeholder className="h-7 w-20" />
        ) : value === null ? (
          <span className={HERO}>—</span>
        ) : percent ? (
          <AnimatedNumber value={value / 100} format={{ style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }} className={`${HERO} @max-[340px]:text-[24px]`} />
        ) : (
          <AnimatedNumber value={value} format={{ notation: "compact", maximumFractionDigits: 2 }} className={`${HERO} @max-[340px]:text-[24px]`} />
        )}
        {change !== null && (
          <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[11px] font-semibold tabular", TIGHT_HIDE, change >= 0 ? "bg-ios-green/15 text-ios-green" : "bg-ios-red/15 text-ios-red")}>
            {changeText}
          </span>
        )}
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>{loading ? "Loading network history…" : value === null ? "Unavailable for this period" : change === null ? note : "vs prior period"}</p>
      <Spark values={series} tint={tint} index={index} height={52} live={false} />
      <button
        type="button"
        aria-pressed={selected}
        aria-controls={controls}
        aria-label={"Chart " + name}
        title={definition}
        onClick={onSelect}
        className="absolute inset-0 rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
    </Widget>
  );
}
