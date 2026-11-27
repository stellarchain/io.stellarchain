"use client";

// Visuals shared by the records widgets (transactions, ledgers, operations,
// effects). Each one enters with a spring after the shell has landed.
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, Sheet } from "./_parts";

const SPRING = { type: "spring", stiffness: 90, damping: 20 } as const;

/** A half ring that fills to `value` (0 to 1); the figure sits in its mouth. */
export function HalfGauge({ value, tint, index, children, className }: { value: number | null; tint: string; index?: number; children: ReactNode; className?: string }) {
  const R = 40,
    ARC = Math.PI * R;
  return (
    <div className={cn("relative mx-auto h-[58px] w-[104px]", className)}>
      <svg viewBox="0 0 100 56" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <path d={`M10 50 A${R} ${R} 0 0 1 90 50`} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-fill-secondary" />
        <motion.path
          d={`M10 50 A${R} ${R} 0 0 1 90 50`}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          stroke={tint}
          strokeDasharray={ARC}
          initial={{ strokeDashoffset: ARC }}
          animate={{ strokeDashoffset: ARC * (1 - Math.min(1, Math.max(0, value ?? 0))) }}
          transition={{ ...SPRING, delay: entranceDelay(index) }}
        />
      </svg>
      <span className="absolute inset-x-0 bottom-0 text-center text-[22px] leading-none font-semibold tracking-tight text-heading">{children}</span>
    </div>
  );
}

/** A full ring of consecutive segments (shares of one whole); the figure sits inside. */
export function Ring({
  segments,
  index,
  size = 84,
  stroke = 9,
  children,
  className,
}: {
  segments: { value: number; tint: string }[];
  index?: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  className?: string;
}) {
  const R = 36 - stroke / 2,
    C = 2 * Math.PI * R;
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  let offset = 0;
  return (
    <div className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={R} fill="none" strokeWidth={stroke} className="stroke-fill-secondary" />
        {total > 0 &&
          segments.map((segment, i) => {
            const share = Math.max(0, segment.value) / total;
            // A hair of gap between segments, so two colours never bleed.
            const length = Math.max(0, share * C - (segments.length > 1 && share > 0 && share < 1 ? 1.5 : 0));
            const at = offset;
            offset += share * C;
            return (
              <motion.circle
                key={i}
                cx="36"
                cy="36"
                r={R}
                fill="none"
                strokeWidth={stroke}
                stroke={segment.tint}
                strokeDashoffset={-at}
                initial={{ strokeDasharray: `0 ${C}` }}
                animate={{ strokeDasharray: `${length} ${C - length}` }}
                transition={{ delay: entranceDelay(index) + i * 0.1, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
              />
            );
          })}
      </svg>
      <span className="relative text-center leading-none">{children}</span>
    </div>
  );
}

/** A horizontal track that fills to `value` (0 to 1) with a spring. */
export function Track({
  value,
  tint,
  index,
  className,
  marker,
  ...aria
}: {
  value: number | null;
  tint: string;
  index?: number;
  className?: string;
  /** A reference tick on the track (0 to 1), for a target or a limit. */
  marker?: number;
} & Pick<React.ComponentProps<"div">, "role" | "aria-label" | "aria-valuenow" | "aria-valuemin" | "aria-valuemax" | "aria-valuetext">) {
  return (
    <div className={cn("relative h-2 rounded-full bg-fill-secondary", className)} {...aria}>
      <div className="absolute inset-0 overflow-hidden rounded-full">
        <motion.div className="h-full rounded-full" style={{ background: tint }} initial={{ width: 0 }} animate={{ width: `${Math.min(1, Math.max(0, value ?? 0)) * 100}%` }} transition={{ ...SPRING, delay: entranceDelay(index) }} />
      </div>
      {marker !== undefined && <span aria-hidden className="absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded-full bg-[var(--ant-color-text-tertiary)]" style={{ left: `${Math.min(1, Math.max(0, marker)) * 100}%` }} />}
    </div>
  );
}

export interface Segment {
  id: string;
  label: string;
  /** The segment's share of the bar's whole, as a number for the graphic only. */
  value: number;
  /** A CSS colour. */
  tint: string;
}

/** One bar parted into shares of a whole. Hover or focus a share to select it. */
export function SegmentBar({ segments, selected, onSelect, index, className }: { segments: Segment[]; selected?: string | null; onSelect?: (id: string | null) => void; index?: number; className?: string }) {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  return (
    <div className={cn("flex h-3.5 overflow-hidden rounded-full bg-fill-tertiary", className)} onMouseLeave={() => onSelect?.(null)} aria-hidden>
      {total > 0 &&
        segments.map((segment, i) => (
          <motion.span
            key={segment.id}
            onMouseEnter={() => onSelect?.(segment.id)}
            className={cn("h-full border-r border-[var(--widget-surface)] transition-opacity duration-200 last:border-r-0", onSelect && "cursor-pointer", selected && selected !== segment.id && "opacity-35")}
            style={{ background: segment.tint }}
            initial={{ width: 0 }}
            animate={{ width: `${(Math.max(0, segment.value) / total) * 100}%` }}
            transition={{ type: "spring", stiffness: 160, damping: 24, delay: entranceDelay(index) + i * 0.07 }}
          />
        ))}
    </div>
  );
}

/** A strip of bars sharing one scale; gaps stay gaps. One bar can be highlighted. */
export function BarStrip({
  values,
  tint,
  highlight,
  highlightTint,
  index,
  className,
  onHover,
}: {
  values: (number | null)[];
  tint: string;
  highlight?: number | null;
  highlightTint?: string;
  index?: number;
  className?: string;
  onHover?: (at: number | null) => void;
}) {
  const max = Math.max(1, ...values.map((value) => value ?? 0));
  return (
    <div
      aria-hidden
      className={cn("flex h-10 items-end gap-[2px]", className)}
      onMouseLeave={() => onHover?.(null)}
      onPointerMove={(event) => {
        if (!onHover || !values.length) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onHover(Math.min(values.length - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * values.length))));
      }}
    >
      {values.map((value, i) => (
        <motion.span
          key={i}
          className={cn("min-w-0 flex-1 origin-bottom rounded-t-[2px]", value === null && "bg-fill-tertiary")}
          style={{ height: value === null ? "8%" : `${Math.max(6, (value / max) * 100)}%`, background: value === null ? undefined : i === highlight ? (highlightTint ?? tint) : tint, opacity: value !== null && highlight != null && i !== highlight ? 0.4 : 1 }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: entranceDelay(index) + Math.min(i, 40) * 0.008, type: "spring", stiffness: 260, damping: 26 }}
        />
      ))}
    </div>
  );
}

/** A strip of cells that light up to `value` (0 to 1), one after another: a share shown as counted units. */
export function CellStrip({ value, tint, cells = 24, index, className }: { value: number | null; tint: string; cells?: number; index?: number; className?: string }) {
  const lit = value === null ? 0 : Math.round(Math.min(1, Math.max(0, value)) * cells);
  return (
    <div aria-hidden className={cn("flex h-5 gap-[3px]", className)}>
      {Array.from({ length: cells }, (_, i) => (
        <motion.span
          key={i}
          className="min-w-0 flex-1 rounded-[3px] bg-fill-secondary"
          initial={{ backgroundColor: "rgba(0,0,0,0)" }}
          animate={i < lit ? { backgroundColor: tint, opacity: 1 } : { backgroundColor: "rgba(127,127,127,0.18)" }}
          transition={{ delay: entranceDelay(index) + i * 0.018, duration: 0.25 }}
        />
      ))}
    </div>
  );
}

/** A label and its value on one hairline row inside a widget. */
export function FactRow({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-7 items-center justify-between gap-3 border-t-[0.5px] border-split text-[12px] first:border-t-0", className)}>
      <dt className="shrink-0 text-tertiary">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-heading tabular">{children}</dd>
    </div>
  );
}

/** The legend dot beside a series name. */
export function Dot({ tint, className }: { tint: string; className?: string }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", className)} style={{ background: tint }} />;
}

/**
 * A sheet of a record's evidence: it opens like a widget (icon chip, title,
 * subtitle, controls) and then grows with its rows. `id` is the anchor the
 * page's links and `?tab=` scroll to.
 */
export function RecordSheet({
  id,
  index,
  icon,
  tint,
  title,
  subtitle,
  extra,
  children,
  className,
  flush = false,
}: {
  id?: string;
  index?: number;
  icon: ReactNode;
  tint: string;
  title: ReactNode;
  subtitle?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Rows run edge to edge under a hairline instead of sitting in the sheet's padding. */
  flush?: boolean;
}) {
  const heading = id ? `${id}-title` : undefined;
  return (
    <Sheet id={id} index={index} aria-labelledby={heading} className={cn("flex scroll-mt-28 flex-col", className)}>
      <div className="p-4">
        <WidgetHeader icon={icon} tint={tint} title={<h2 id={heading}>{title}</h2>} subtitle={subtitle} extra={extra} />
      </div>
      <div className={cn("min-w-0", flush ? "border-t-[0.5px] border-split" : "px-4 pb-4")}>{children}</div>
    </Sheet>
  );
}

/** A UTC day as "12 Nov", with the year on request. Lives here, not in the chart widget, so its users do not import the chart. */
export const recordsDayLabel = (date: string, year = false) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
