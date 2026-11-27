"use client";

import { Checkmark16Regular } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, Placeholder } from "./_parts";

export interface RankRow {
  id: string;
  label: string;
  /** A second, quieter line: a family, a date range, an identifier. */
  detail?: string;
  /** The figure in the source's own wording. */
  value: string;
  /** The row's bar, 0 to 1. */
  share: number;
  /** A series colour, when rows are chart series. */
  color?: string;
  /** For toggle rows: whether the row's series is shown. */
  pressed?: boolean;
  title?: string;
}

/**
 * Stellar · large. A ranked list of what an aggregate metric is made of: a
 * label, its figure and a bar that grows with a spring. When rows are chart
 * series they are toggles, so the list is also the chart's filter.
 */
export function AnalyticsRankWidget({
  index,
  icon,
  tint,
  title,
  subtitle,
  extra,
  toolbar,
  rows,
  status,
  empty,
  loading,
  onToggle,
  filter = false,
  className,
  listLabel,
  slot,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  title: string;
  subtitle?: ReactNode;
  extra?: ReactNode;
  /** Presets and search above the list. */
  toolbar?: ReactNode;
  rows: RankRow[];
  /** One line under the list: what is selected, what is hidden. */
  status?: ReactNode;
  empty?: ReactNode;
  loading?: boolean;
  onToggle?: (id: string) => void;
  /** Rows are series filters: a row that is off sits back. Otherwise rows pick one thing to inspect. */
  filter?: boolean;
  className?: string;
  listLabel?: string;
  slot?: string;
}) {
  return (
    <Widget size="large" index={index} label={title} className={className}>
      <WidgetHeader icon={icon} tint={tint} title={title} subtitle={subtitle} extra={extra} />
      <div className="mt-2.5 flex min-h-0 flex-1 flex-col" data-slot={slot}>
        {toolbar && <div className="mb-2 flex shrink-0 flex-col gap-2">{toolbar}</div>}
        {loading ? (
          <div className="flex flex-col gap-2" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <Placeholder key={i} className="h-8 w-full rounded-lg" />
            ))}
          </div>
        ) : !rows.length ? (
          <div className="grid min-h-0 flex-1 place-items-center text-center text-[11px] leading-[18px] text-tertiary">{empty ?? "Nothing to rank in this period."}</div>
        ) : (
          <ul className="-mx-2 flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-2" aria-label={listLabel}>
            {rows.map((row, i) => {
              const dim = filter && row.pressed === false;
              const body = (
                <>
                  <span className="flex min-w-0 items-center gap-2">
                    {/* A dot keys a row to its chart series; rows that are not series carry their colour in the bar alone. */}
                    {filter && row.color && <span aria-hidden className={cn("size-2 shrink-0 rounded-full", dim && "opacity-40")} style={{ background: row.color }} />}
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className={cn("truncate text-[13px] font-medium", dim ? "text-tertiary" : "text-heading")}>{row.label}</span>
                      {row.detail && <span className="truncate text-[10px] text-tertiary">{row.detail}</span>}
                    </span>
                    <span className={cn("shrink-0 text-[12px] font-semibold tabular", dim ? "text-tertiary" : "text-heading")}>{row.value}</span>
                    {onToggle && <Checkmark16Regular aria-hidden className={cn("size-3.5 shrink-0 transition-opacity duration-mid", row.pressed ? "text-ios-blue opacity-100" : "opacity-0")} />}
                  </span>
                  <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-fill-secondary">
                    <motion.span
                      className={cn("block h-full rounded-full", dim && "opacity-40")}
                      style={{ background: row.color ?? tint }}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, Math.max(0, row.share * 100))}%` }}
                      transition={{ delay: entranceDelay(index) + Math.min(i, 12) * 0.03, type: "spring", stiffness: 90, damping: 20 }}
                    />
                  </span>
                </>
              );
              return (
                <li key={row.id} className={cn("flex max-h-14 min-h-10 flex-1 shrink-0 flex-col justify-center", i > 0 && "border-t-[0.5px] border-split")}>
                  {onToggle ? (
                    <button
                      type="button"
                      aria-pressed={row.pressed}
                      title={row.title}
                      onClick={() => onToggle(row.id)}
                      className="-mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1.5 text-left outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue focus-visible:ring-inset"
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="py-1.5" title={row.title}>
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {status && <div className="mt-2 flex min-h-5 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-tertiary">{status}</div>}
      </div>
    </Widget>
  );
}
