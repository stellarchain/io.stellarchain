"use client";

// Shared pieces for the market, pool and claimable-balance widgets.
import { motion, useReducedMotion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";
import { AnimatedNumber, type AnimatedNumberProps } from "@/motion/animated-number";
import { useEntranceSettled } from "@/motion/entrance";
import { ENTRANCE_EASE, ENTRANCE_MAX_STEPS, ENTRANCE_STEP } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

/**
 * A rolling figure. NumberFlow draws its digits in a shadow root, where
 * neither `textContent` nor a screen reader finds one clean string, so the
 * same formatted text sits beside it for assistive technology.
 */
export function Figure({
  value,
  format,
  prefix = "",
  suffix = "",
  className,
}: {
  value: number;
  format?: AnimatedNumberProps["format"];
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const text = prefix + new Intl.NumberFormat("en-US", format as Intl.NumberFormatOptions).format(value) + suffix;
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        <AnimatedNumber value={value} format={format} prefix={prefix || undefined} suffix={suffix || undefined} />
      </span>
    </span>
  );
}

/**
 * An exact figure: a decimal string, shown as written. A float could not hold
 * it, so it does not roll; the whole figure settles in when it changes.
 */
export function ExactText({ text, className, title }: { text: string; className?: string; title?: string }) {
  return (
    <span className={className} title={title}>
      <span key={text} className="tick motion-reduce:animate-none">
        {text}
      </span>
    </span>
  );
}

/** A soft change pill for a percentage already formatted by the page's model. On the dark tint the system red is short of AA for small text, so it takes a lighter red there. */
export function ChangeTag({ value, text, className, animated = true }: { value: number | null; text: string; className?: string; animated?: boolean }) {
  const tone = value === null || !Number.isFinite(value) || value === 0 ? "bg-fill-tertiary text-secondary" : value > 0 ? "bg-ios-green/12 text-ios-green" : "bg-ios-red/10 text-ios-red [.dark_&]:text-[#ff6961]";
  return (
    <span title={value === null ? "Change unavailable" : `${value}%`} className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[11px] font-semibold whitespace-nowrap tabular", tone, className)}>
      {animated ? <span key={text} className="tick motion-reduce:animate-none">{text}</span> : text}
    </span>
  );
}

/**
 * A three-word widget title that keeps to one line in a phone's 171px cell:
 * below `sm` the middle word is hidden ("Sponsor can claim" reads "Sponsor
 * claim"). The full title stays in the DOM and in the widget's label.
 */
export function ShortTitle({ text }: { text: string }) {
  const words = text.split(" ");
  if (words.length < 2) return <>{text}</>;
  const [first, ...rest] = words;
  const last = rest.pop()!;
  // Two words drop the second; three or more drop the middle.
  return rest.length ? (
    <>
      {first}
      <span className="max-sm:hidden"> {rest.join(" ")}</span> {last}
    </>
  ) : (
    <>
      {first}
      <span className="max-sm:hidden"> {last}</span>
    </>
  );
}

/** A small tile inside a widget: a label over one figure. */
export function Tile({ label, children, title, className }: { label: ReactNode; children: ReactNode; title?: string; className?: string }) {
  return (
    <div title={title} className={cn("flex min-w-0 flex-col gap-1 rounded-[12px] bg-fill-tertiary px-2.5 py-2", className)}>
      <dt className="truncate text-[10px] leading-none text-tertiary tabular">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 truncate text-[13px] leading-[18px] font-semibold text-heading tabular">{children}</dd>
    </div>
  );
}

export interface SplitPart {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** A stacked share bar. Segments grow from the left with a spring; decorative, callers write the values. */
export function SplitBar({ parts, index, className, animated = true }: { parts: SplitPart[]; index?: number; className?: string; animated?: boolean }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div aria-hidden="true" className={cn("flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-fill-secondary", className)}>
      {total > 0 &&
        parts
          .filter((part) => part.value > 0)
          .map((part, i) => {
            const style = { width: `${(part.value / total) * 100}%`, background: part.color };
            const segmentClassName = "h-full min-w-[2px] origin-left first:rounded-l-full last:rounded-r-full";
            return animated ? (
              <motion.span
                key={part.key}
                className={segmentClassName}
                style={style}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 160, damping: 24 }}
              />
            ) : <span key={part.key} className={segmentClassName} style={style} />;
          })}
    </div>
  );
}

/** Sums a long series into at most `count` bins, so a strip of bars stays readable. A bin with no observation stays null. */
export function sumBins(values: (number | null)[], count = 28): (number | null)[] {
  if (values.length <= count) return values;
  const size = Math.ceil(values.length / count);
  const bins: (number | null)[] = [];
  for (let start = 0; start < values.length; start += size) {
    const known = values.slice(start, start + size).filter((value): value is number => value !== null && Number.isFinite(value));
    bins.push(known.length ? known.reduce((sum, value) => sum + value, 0) : null);
  }
  return bins;
}

/** A strip of bars for a short series. Gaps stay gaps; one bar is drawn at full strength. */
export function BarStrip({
  values,
  tint,
  index,
  accent,
  className,
}: {
  values: (number | null)[];
  tint: string;
  index?: number;
  /** The bar drawn at full strength: the newest of a time series by default, the first of a ranking. */
  accent?: number;
  className?: string;
}) {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value));
  const max = Math.max(...known, 0);
  if (!known.length || max <= 0) return <div aria-hidden="true" className={cn("max-h-10 min-h-0 flex-1", className)} />;
  return (
    <div aria-hidden="true" className={cn("flex max-h-10 min-h-0 flex-1 items-end gap-[2px]", className)}>
      {values.map((value, i) => (
        <motion.span
          key={i}
          className="max-w-3.5 min-w-0 flex-1 origin-bottom rounded-[2px]"
          style={{ height: value === null ? 0 : `${Math.max(8, (value / max) * 100)}%`, background: tint, opacity: i === (accent ?? values.length - 1) ? 1 : 0.45 }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: entranceDelay(index) + Math.min(i, 40) * 0.008, type: "spring", stiffness: 260, damping: 34 }}
        />
      ))}
    </div>
  );
}

/** One ranked row of a list widget: a share bar under a name and its figures. */
export function ShareRow({ lead, name, value, share, tint, index, order, animated = true }: { lead?: ReactNode; name: ReactNode; value: ReactNode; share: number; tint: string; index?: number; order: number; animated?: boolean }) {
  const fill = {
    className: "h-full origin-left rounded-full",
    style: { width: `${Math.max(2, Math.min(100, share))}%`, background: tint },
  };
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2 text-[12px] leading-[18px]">
        {lead}
        <span className="min-w-0 flex-1 truncate font-medium text-heading">{name}</span>
        <span className="shrink-0 text-secondary tabular">{value}</span>
        <span className="w-9 shrink-0 text-right text-tertiary tabular">{share > 0 && share < 1 ? "<1" : share.toFixed(0)}%</span>
      </div>
      <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-fill-secondary">
        {animated ? <motion.div
          {...fill}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: entranceDelay(index) + order * 0.05, type: "spring", stiffness: 160, damping: 24 }}
        /> : <div {...fill} />}
      </div>
    </li>
  );
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

/** A ring that fills to a share of one. Decorative: the caller writes the figure, here or beside it. */
export function Ring({ value, tint, index, size = 60, stroke = 7, children }: { value: number | null; tint: string; index?: number; size?: number; stroke?: number; children?: ReactNode }) {
  const radius = (size - stroke) / 2,
    length = 2 * Math.PI * radius;
  return (
    <div aria-hidden="true" className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--ant-color-fill-secondary)" strokeWidth={stroke} />
        {value !== null && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={tint}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={length}
            initial={{ strokeDashoffset: length }}
            animate={{ strokeDashoffset: length * (1 - unit(value)) }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 60, damping: 18 }}
          />
        )}
      </svg>
      {children && <span className="absolute text-[11px] font-semibold text-heading tabular">{children}</span>}
    </div>
  );
}

/** A meter that swings from its centre: right and green for a rise, left and red for a fall, up to `band` either side. */
export function Meter({ value, band, index, centre = "bg-[var(--ant-color-text-tertiary)]", labels, className }: { value: number | null; band: number; index?: number; centre?: string; labels: [string, string, string]; className?: string }) {
  const reach = value === null ? 0 : (Math.min(band, Math.abs(value)) / band) * 50;
  const rise = (value ?? 0) >= 0;
  return (
    <div aria-hidden="true" className={className}>
      <div className="relative h-2 rounded-full bg-fill-secondary">
        {value !== null && value !== 0 && (
          <motion.span
            className={cn("absolute inset-y-0 rounded-full", rise ? "left-1/2 origin-left bg-ios-green" : "right-1/2 origin-right bg-ios-red")}
            style={{ width: `${Math.max(2, reach)}%` }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 140, damping: 22 }}
          />
        )}
        <span className={cn("absolute top-1/2 left-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-widget-surface", centre)} />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] leading-none text-tertiary tabular">
        {labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}

const SCALE = ["1", "10", "100", "1K", "10K", "100K", "1M", "10M", "100M", "1B", "10B", "100B", "1T"];

/** Powers of ten as pips: how large a count is at a glance. The exact figure is the widget's hero. */
export function Magnitude({ value, tint, index, steps = 8, className }: { value: number | null; tint: string; index?: number; steps?: number; className?: string }) {
  const filled = value !== null && value >= 1 ? Math.min(steps, Math.floor(Math.log10(value)) + 1) : 0;
  return (
    <div aria-hidden="true" className={className}>
      <div className="flex gap-[3px]">
        {Array.from({ length: steps }, (_, step) => (
          <span key={step} className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary">
            {step < filled && (
              <motion.span
                className="block size-full origin-left rounded-full"
                style={{ background: tint, opacity: 0.45 + (0.55 * (step + 1)) / filled }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: entranceDelay(index) + step * 0.05, type: "spring", stiffness: 200, damping: 30 }}
              />
            )}
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] leading-none text-tertiary tabular">
        <span>1</span>
        <span>powers of ten</span>
        <span>{SCALE[steps - 1]}</span>
      </div>
    </div>
  );
}

/** A track from zero to a ceiling with one fill, for a rate that has a natural scale. */
export function ScaleTrack({ value, max, tint, index, labels, className }: { value: number | null; max: number; tint: string; index?: number; labels: [string, string]; className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      <div className="h-2 overflow-hidden rounded-full bg-fill-secondary">
        {value !== null && (
          <motion.div
            className="h-full origin-left rounded-full"
            style={{ width: `${Math.max(2, unit(value / max) * 100)}%`, background: tint }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 140, damping: 22 }}
          />
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] leading-none text-tertiary tabular">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  );
}

/** One row of a ranked list widget: a lead, a name over a note, a figure over its share, and the share as a bar. Rows share the cell's height. */
export function RankRow({ lead, name, sub, value, share, tint, index, order }: { lead?: ReactNode; name: ReactNode; sub?: ReactNode; value: ReactNode; share: number; tint: string; index?: number; order: number }) {
  return (
    <li className="flex max-h-[84px] min-h-0 min-w-0 flex-1 flex-col justify-center gap-1.5 border-split not-first:border-t-[0.5px]">
      <div className="flex min-w-0 items-center gap-2.5">
        {lead}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13px] leading-[18px] font-semibold text-heading">{name}</span>
          {sub && <span className="truncate text-[11px] leading-4 text-tertiary tabular">{sub}</span>}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <span className="text-[13px] leading-[18px] font-semibold text-heading tabular">{value}</span>
          <span className="text-[11px] leading-4 text-tertiary tabular">{share > 0 && share < 1 ? "<1" : share.toFixed(0)}%</span>
        </div>
      </div>
      <div aria-hidden="true" className="h-1 shrink-0 overflow-hidden rounded-full bg-fill-secondary">
        <motion.div
          className="h-full origin-left rounded-full"
          style={{ width: `${Math.max(2, Math.min(100, share))}%`, background: tint }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: entranceDelay(index) + order * 0.05, type: "spring", stiffness: 160, damping: 24 }}
        />
      </div>
    </li>
  );
}

/**
 * A grid cell that is not a `Widget`: a chart or a panel that carries its own
 * surface and spans. It plays the widget shell's entrance, so a board lands as
 * one.
 */
export function BoardCell({ index = 0, className, children, ...props }: ComponentProps<typeof motion.div> & { index?: number }) {
  const reduce = useReducedMotion();
  const skipEntrance = useEntranceSettled();
  return (
    <motion.div
      className={cn("min-h-0 min-w-0", className)}
      // The shell's entrance: once, on the first page of a visit (see `@/motion/entrance`).
      initial={reduce || skipEntrance ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: ENTRANCE_STEP * Math.min(index, ENTRANCE_MAX_STEPS), duration: 0.24, ease: ENTRANCE_EASE }}
      {...props}
    >
      {children}
    </motion.div>
  );
}
