"use client";

// Shared visuals for the account widgets: a donut, a half gauge, a track and a
// segmented bar, all entering with the kit's spring after the shell has landed.
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

export interface Segment {
  key: string;
  label: string;
  /** Any non-negative weight; the visual normalises the set. */
  value: number;
  color: string;
}

/** The series colours an allocation cycles through, largest share first. */
export const SERIES = ["var(--ios-blue)", "var(--ios-teal)", "var(--ios-purple)", "var(--ios-orange)", "var(--ios-mint)", "var(--ios-pink)", "var(--ios-indigo)"];
/** Everything outside the named segments. */
export const REST = "var(--ant-color-text-quaternary)";

/** Display-only compacting of a decimal-safe figure; the exact string stays in a title. */
export const COMPACT = { notation: "compact", maximumFractionDigits: 2 } as const;

/** A donut whose segments grow in order; hovering one dims the rest. */
export function Donut({
  segments,
  size = 132,
  stroke = 14,
  index,
  focus,
  onFocus,
  children,
  className,
}: {
  segments: Segment[];
  size?: number;
  stroke?: number;
  index?: number;
  focus?: string | null;
  onFocus?: (key: string | null) => void;
  /** Centre content. */
  children?: ReactNode;
  className?: string;
}) {
  const r = (size - stroke) / 2,
    c = 2 * Math.PI * r,
    gap = segments.length > 1 ? 3 : 0;
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  let acc = 0;
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }} onMouseLeave={() => onFocus?.(null)}>
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-fill-secondary" />
        {total > 0 &&
          segments.map((segment, i) => {
            const share = Math.max(0, segment.value) / total,
              start = acc;
            acc += share;
            return (
              <motion.circle
                key={segment.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={segment.color}
                strokeWidth={stroke}
                onMouseEnter={() => onFocus?.(segment.key)}
                initial={{ strokeDasharray: `0 ${c}`, strokeDashoffset: -start * c, opacity: 1 }}
                animate={{ strokeDasharray: `${Math.max(0, share * c - gap)} ${c}`, strokeDashoffset: -start * c, opacity: focus && focus !== segment.key ? 0.3 : 1 }}
                transition={{
                  strokeDasharray: { type: "spring", stiffness: 70, damping: 16, delay: entranceDelay(index) + i * 0.08 },
                  strokeDashoffset: { type: "spring", stiffness: 70, damping: 16 },
                  opacity: { duration: 0.2 },
                }}
              />
            );
          })}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

const ARC = Math.PI * 40;
/** A half ring that fills to `value` percent; `null` leaves the track empty. */
export function HalfGauge({ value, tint, index, children, className }: { value: number | null; tint: string; index?: number; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("relative h-[58px] w-[104px]", className)}>
      <svg viewBox="0 0 100 56" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <path d="M10 50 A40 40 0 0 1 90 50" fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-fill-secondary" />
        <motion.path
          d="M10 50 A40 40 0 0 1 90 50"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          stroke={tint}
          strokeDasharray={ARC}
          initial={{ strokeDashoffset: ARC }}
          animate={{ strokeDashoffset: ARC * (1 - Math.min(100, Math.max(0, value ?? 0)) / 100) }}
          transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">{children}</div>
    </div>
  );
}

/** A track that fills to `value` percent. It is a progress bar when it carries a label. */
export function Track({
  value,
  tint = "var(--ios-blue)",
  index,
  label,
  valueText,
  className,
}: {
  value: number | null;
  tint?: string;
  index?: number;
  label?: string;
  valueText?: string;
  className?: string;
}) {
  const width = Math.min(100, Math.max(0, value ?? 0));
  return (
    <div
      className={cn("h-2 overflow-hidden rounded-full bg-fill-secondary", className)}
      {...(label
        ? { role: "progressbar", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": value === null ? undefined : Math.round(width), "aria-valuetext": valueText }
        : { "aria-hidden": true })}
    >
      <motion.div className="h-full rounded-full" style={{ background: tint }} initial={{ width: 0 }} animate={{ width: `${width}%` }} transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }} />
    </div>
  );
}

/**
 * One bar split by share. The parts are plain elements with a short CSS
 * transition: an account's prices arrive one by one for as long as it has
 * assets to price, and a spring re-targeted on each arrival kept the bar in
 * motion (and wrote a style every frame) for that whole time.
 */
export function SegmentBar({ segments, focus, onFocus, className }: { segments: Segment[]; /** Kept for call sites; the bar no longer staggers an entrance. */ index?: number; focus?: string | null; onFocus?: (key: string | null) => void; className?: string }) {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  return (
    <div className={cn("flex h-2.5 gap-[3px] overflow-hidden rounded-full", total > 0 ? "" : "bg-fill-secondary", className)} aria-hidden onMouseLeave={() => onFocus?.(null)}>
      {total > 0 &&
        segments.map((segment) => (
          <span
            key={segment.key}
            className={cn("h-full min-w-[3px] rounded-full transition-[flex-grow,opacity] duration-200 ease-out motion-reduce:transition-none", focus && focus !== segment.key && "opacity-30")}
            style={{ background: segment.color, flexGrow: Math.max(0, segment.value), flexBasis: 0 }}
            onMouseEnter={() => onFocus?.(segment.key)}
          />
        ))}
    </div>
  );
}

/**
 * The row of a plain-text hero figure. A rolling figure pads its digits for the
 * roll and so makes a 44px row with the digits 8px down; a figure that is plain
 * text takes the same box, so every hero in a row of widgets sits on one line
 * and the notes under them start together.
 */
export const ACCOUNT_HERO_ROW = "mt-[var(--account-hero-gap,0.625rem)] flex min-w-0 items-baseline gap-1";
export const PLAIN_HERO_ROW = `${ACCOUNT_HERO_ROW} h-11 pt-2`;

/** A fact beside a ring or gauge, for a widget wide enough to carry more than its figure. */
export function FactRow({ label, value, first, tone }: { label: ReactNode; value: ReactNode; first?: boolean; tone?: string }) {
  return (
    <li className={cn("flex min-w-0 items-center justify-between gap-3 py-[5px] text-[12px] leading-[18px]", !first && "border-t-[0.5px] border-split")}>
      <span className="min-w-0 truncate text-secondary">{label}</span>
      <span className={cn("shrink-0 font-semibold tabular", tone ?? "text-heading")}>{value}</span>
    </li>
  );
}

/** A legend row under or beside a split visual: dot, name, figure. */
export function LegendRow({ color, label, value, dim, onFocus, first }: { color: string; label: ReactNode; value: ReactNode; dim?: boolean; onFocus?: (on: boolean) => void; first?: boolean }) {
  return (
    <li
      className={cn("flex min-w-0 items-center gap-2 py-[5px] text-[12px] leading-[18px] transition-opacity duration-mid", !first && "border-t-[0.5px] border-split", dim && "opacity-40")}
      onMouseEnter={() => onFocus?.(true)}
      onMouseLeave={() => onFocus?.(false)}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0 flex-1 truncate text-secondary">{label}</span>
      <span className="shrink-0 font-semibold text-heading tabular">{value}</span>
    </li>
  );
}
