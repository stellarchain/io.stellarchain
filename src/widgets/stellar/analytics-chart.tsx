"use client";

import type { ComponentProps, ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, UNIT } from "./_parts";

/**
 * Stellar · extra large. The selected metric's chart: the period's figure as the
 * hero beside the period controls, the chart taking the free height, and the
 * legend with the reading of a selected point at the foot. The chart itself is
 * passed in, so every metric kind shares one shell. On two columns it takes a
 * third row, so the chart keeps its room under controls that wrap.
 */
export function AnalyticsChartWidget({
  index,
  icon,
  tint,
  title,
  subtitle,
  controls,
  reading,
  toolbar,
  legend,
  footer,
  tall = false,
  children,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  /** The chart's own title; tests address it as the card title. */
  title: ReactNode;
  subtitle?: ReactNode;
  /** Chart-only controls in the header: style or measure toggles. */
  controls?: ReactNode;
  /** The hero line: a `ChartHero` figure with what it is a figure of. */
  reading?: ReactNode;
  /** Period controls, on the hero's line. */
  toolbar?: ReactNode;
  legend?: ReactNode;
  /** A note about the chart, at the end of the legend's line. */
  footer?: ReactNode;
  /** Charts with their own inspector take the third row on every width. */
  tall?: boolean;
  children: ReactNode;
}) {
  return (
    <Widget size="xlarge" index={index} className={tall ? "row-span-3" : "@max-[831px]:row-span-3"}>
      <WidgetHeader icon={icon} tint={tint} title={<span data-slot="card-title">{title}</span>} subtitle={subtitle} extra={controls ? <div className="flex shrink-0 items-center gap-1.5">{controls}</div> : undefined} />
      {/* Rows are packed from the left: controls only end a row when a reading or a legend starts it. */}
      {(reading || toolbar) && (
        <div className={cn("mt-2.5 flex flex-wrap items-end gap-x-4 gap-y-2", reading && "justify-between")}>
          {reading}
          {toolbar}
        </div>
      )}
      <div className="relative mt-2 min-h-0 flex-1">{children}</div>
      {(legend || footer) && (
        <div className={cn("mt-1.5 flex min-h-6 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-secondary", legend && "justify-between")}>
          {legend && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{legend}</div>}
          {footer}
        </div>
      )}
    </Widget>
  );
}

/** The chart's hero line: one figure, its unit, and what it reads (a date, a pill, a clear button). */
export function ChartHero({ value, unit, children, ...props }: { value: ReactNode; unit?: ReactNode; children?: ReactNode } & Omit<ComponentProps<"div">, "children">) {
  return (
    <div className="flex min-h-8 min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1" {...props}>
      <span className={cn(HERO, "text-[32px]")}>{value}</span>
      {unit && <span className={cn(UNIT, "truncate")}>{unit}</span>}
      {children && <span className="flex min-w-0 flex-wrap items-center gap-1.5 self-center pl-1 text-[11px] text-tertiary">{children}</span>}
    </div>
  );
}

/** A legend entry: the series' colour as a dot, or a dash for a dashed line. */
export function LegendKey({ color, dashed = false, children }: { color: string; dashed?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {dashed ? <span aria-hidden className="w-3 border-t-[1.5px] border-dashed" style={{ borderColor: color }} /> : <span aria-hidden className="size-1.5 rounded-full" style={{ background: color }} />}
      {children}
    </span>
  );
}
