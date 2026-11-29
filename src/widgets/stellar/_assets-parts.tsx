"use client";

// Shared pieces for the asset widgets (asset-*.tsx). Same rules as _parts.tsx:
// iOS colours for data, antd tokens for neutrals, one short entrance as the shell lands.
import { motion } from "motion/react";
import { type ReactNode, useId, useRef, useState } from "react";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, smoothPath } from "./_parts";

/** A distinct iOS colour per series, so no two segments of one bar share a hue. */
export const SERIES_TINTS = [
  "var(--ios-blue)",
  "var(--ios-mint)",
  "var(--ios-orange)",
  "var(--ios-purple)",
  "var(--ios-pink)",
  "var(--ios-teal)",
  "var(--ios-indigo)",
  "var(--ios-yellow)",
] as const;

/**
 * For a small widget's header: on the narrowest phones a cell is under 170px
 * wide (a board under 356px), too narrow for a long title on one line, so the
 * title takes two lines and the subtitle steps aside. They read the board, as
 * `WidgetHeader` does: a header inside a widget's own container would take
 * that container for a phone-width board and draw its compact form on desktop.
 */
export const NARROW_TITLE = "@max-[355px]:whitespace-normal @max-[355px]:text-left @max-[355px]:leading-[1.15]";
export const NARROW_HIDE = "@max-[355px]:hidden";

/** A decimal string of non-negative digits as a bigint, or null. */
export const integer = (value?: string | null) => (typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : null);

const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
/** A count in compact form above 10,000 and in full below it. */
export function compactCount(value: bigint | number | null, sign = false) {
  if (value === null) return "—";
  const n = Number(value);
  return (sign && n > 0 ? "+" : "") + (Math.abs(n) < 10000 ? n.toLocaleString("en-US") : COMPACT.format(n));
}

/** A static change pill for dense tables, where rolling digits per cell would cost too much. `value` is a percentage. */
export function DeltaPill({ value, className, title = "Price comparison unavailable" }: { value: number | null; className?: string; title?: string }) {
  if (value === null || !Number.isFinite(value))
    return (
      <span className={cn("text-tertiary", className)} title={title}>
        —
      </span>
    );
  const rounded = Math.round(value * 100) / 100;
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[11px] font-semibold whitespace-nowrap tabular",
        // A 10% tint in light: the deepened text shades fall under 4.5:1 on a 15% one.
        rounded > 0 ? "bg-ios-green/10 text-ios-green dark:bg-ios-green/15" : rounded < 0 ? "bg-ios-red/10 text-ios-red dark:bg-ios-red/15" : "bg-fill-tertiary text-secondary",
        className,
      )}
    >
      {rounded > 0 ? "+" : ""}
      {rounded.toFixed(2)}%
    </span>
  );
}

export interface Segment {
  key: string;
  label: string;
  /** Share of the whole, 0 to 100; null when the source does not report it. */
  share: number | null;
  tint: string;
}

/**
 * A segmented track: each segment grows to its share once, a hairline of
 * surface colour between them. Hovering or focusing a segment reports it.
 */
export function SegmentBar({
  segments,
  index,
  active,
  onActive,
  className,
}: {
  segments: Segment[];
  index?: number;
  active?: string | null;
  onActive?: (key: string | null) => void;
  className?: string;
}) {
  const delay = entranceDelay(index);
  return (
    <div className={cn("flex h-2.5 overflow-hidden rounded-full bg-fill-tertiary", className)} aria-hidden onMouseLeave={() => onActive?.(null)}>
      {segments.map((segment, i) => (
        <motion.span
          key={segment.key}
          onMouseEnter={() => onActive?.(segment.key)}
          className={cn("h-full border-r border-[var(--widget-surface)] transition-opacity duration-200 last:border-r-0", active && active !== segment.key && "opacity-35")}
          style={{ background: segment.tint }}
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(0, segment.share ?? 0)}%` }}
transition={{ duration: 0.4, ease: "easeOut", delay: delay + i * 0.03 }}
        />
      ))}
    </div>
  );
}

/** A thin track for one share of a whole: how much of the supply sits somewhere. */
export function ShareTrack({ share, tint, index, className }: { share: number | null; tint: string; index?: number; className?: string }) {
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-fill-tertiary", className)} aria-hidden>
      <motion.div
        className="h-full rounded-full"
        style={{ background: tint, minWidth: share ? 4 : 0 }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(0, share ?? 0))}%` }}
transition={{ delay: entranceDelay(index), duration: 0.4, ease: "easeOut" }}
      />
    </div>
  );
}

export interface TrendPoint {
  label: string;
  value: number | null;
  provisional?: boolean;
}

/**
 * An edge-to-edge area chart for a widget: a gradient under a line, gaps left
 * as gaps, and a crosshair that reports the point under the pointer. The
 * caller owns the readout, so the hero figure can follow the pointer.
 */
export function TrendArea({
  points,
  tint = "var(--ios-blue)",
  index,
  hovered,
  onHover,
  floor = false,
  minSpan = 0,
  axis,
  connect = false,
  className,
  label,
}: {
  points: TrendPoint[];
  tint?: string;
  index?: number;
  hovered: number | null;
  onHover: (index: number | null) => void;
  /** Start the value axis at zero instead of the lowest observation. */
  floor?: boolean;
  /**
   * The least the value axis spans, as a fraction of the middle value. A fitted
   * axis stretches whatever it is given to the full height, so a price that
   * moved a hundredth of a percent would draw as a mountain range; with a
   * least span it draws as the level line it is.
   */
  minSpan?: number;
  /** Labels the top, middle and bottom of the value axis in a gutter on the right, with a hairline at each. */
  axis?: boolean;
  /** Join observations across missing periods, for sparse long histories; each stays at its own date. */
  connect?: boolean;
  className?: string;
  label: string;
}) {
  const uid = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState(false);
  const present = points.filter((point) => point.value !== null);
  const W = 100,
    H = 60,
    XMAX = 98,
    TOP = 6,
    BOTTOM = 4;
  if (present.length < 2) return <div className={className} role="img" aria-label={label} />;
  let high = Math.max(...present.map((point) => point.value!)),
    low = floor ? 0 : Math.min(...present.map((point) => point.value!));
  const least = Math.abs((high + low) / 2) * minSpan;
  if (!floor && high - low < least) {
    const middle = (high + low) / 2;
    low = middle - least / 2;
    high = middle + least / 2;
  }
  const span = high - low || 1;
  const ticks = axis ? [high, (high + low) / 2, low] : [];
  // As many decimals as tell neighbouring ticks apart, the same on all three.
  const digits = Math.min(8, Math.max(0, Math.ceil(-Math.log10(span / 2)) + 1));
  const tickLabel = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const x = (i: number) => (points.length === 1 ? XMAX : (i / (points.length - 1)) * XMAX);
  const y = (value: number) => H - BOTTOM - ((value - low) / span) * (H - TOP - BOTTOM);
  // Consecutive observations form a run; a missing day ends it.
  const runs: [number, number][][] = [];
  points.forEach((point, i) => {
    if (point.value === null) return;
    const previous = points[i - 1];
    if (!runs.length || (!connect && (!previous || previous.value === null))) runs.push([]);
    runs[runs.length - 1].push([x(i), y(point.value)]);
  });
  const at = (clientX: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / (rect.width * (XMAX / W))));
    const target = Math.round(t * (points.length - 1));
    // Snap to the nearest observation, so a gap never reads as a value.
    let best = -1;
    points.forEach((point, i) => {
      if (point.value !== null && (best < 0 || Math.abs(i - target) < Math.abs(best - target))) best = i;
    });
    onHover(best < 0 ? null : best);
  };
  const lastIndex = points.reduce((found, point, i) => (point.value !== null ? i : found), -1);
  const focus = hovered !== null && points[hovered]?.value !== null ? hovered : null;
  const plot = (
    <div
      ref={box}
      role="img"
      aria-label={label}
      className={cn("relative cursor-crosshair touch-pan-y", axis ? "min-w-0 flex-1" : className)}
      onPointerEnter={(event) => event.pointerType === "mouse" && at(event.clientX)}
      onPointerMove={(event) => (event.pointerType === "mouse" || pressed) && at(event.clientX)}
      onPointerDown={(event) => {
        setPressed(true);
        at(event.clientX);
      }}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => {
        setPressed(false);
        onHover(null);
      }}
    >
      {ticks.map((tick) => (
        <span key={tick} aria-hidden className="pointer-events-none absolute inset-x-0 border-t-[0.5px] border-split" style={{ top: `${(y(tick) / H) * 100}%` }} />
      ))}
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={`trend-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={tint} stopOpacity={0.24} />
            <stop offset="100%" stopColor={tint} stopOpacity={0} />
          </linearGradient>
        </defs>
        {runs.map((run, i) => {
          if (run.length < 2)
            return <line key={i} x1={run[0][0]} x2={run[0][0]} y1={run[0][1]} y2={run[0][1]} stroke={tint} strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />;
          const line = smoothPath(run);
          const area = `${line} L${run[run.length - 1][0]} ${H} L${run[0][0]} ${H} Z`;
          return (
            <g key={i}>
              <path d={area} fill={`url(#trend-${uid})`} />
              <motion.path
                d={line}
                fill="none"
                stroke={tint}
                strokeWidth={1.8}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: entranceDelay(index), duration: 0.4, ease: "easeOut" }}
              />
            </g>
          );
        })}
      </svg>
      {focus !== null ? (
        <>
          <span className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-[var(--ant-color-text-tertiary)]" style={{ left: `${x(focus)}%` }} />
          <span
            className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--widget-surface)]"
            style={{ left: `${x(focus)}%`, top: `${(y(points[focus].value!) / H) * 100}%`, background: tint }}
          />
        </>
      ) : lastIndex >= 0 ? (
        <span
          className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${x(lastIndex)}%`, top: `${(y(points[lastIndex].value!) / H) * 100}%`, background: tint, boxShadow: `0 0 0 3px color-mix(in oklab, ${tint} 24%, transparent)` }}
        />
      ) : null}
    </div>
  );
  if (!axis) return plot;
  return (
    <div className={cn("flex", className)}>
      {plot}
      {/* The value axis: three labels, each centred on its hairline. */}
      <div aria-hidden className="relative w-[52px] shrink-0 text-right font-mono text-[10px] leading-none text-tertiary tabular">
        {ticks.map((tick) => (
          <span key={tick} className="absolute right-4 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(y(tick) / H) * 100}%` }}>
            {tickLabel(tick)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A small label over a value, for the fact rows inside a wider widget. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <dt className="text-[11px] leading-[14px] text-tertiary">{label}</dt>
      <dd className="flex min-h-5 min-w-0 items-center text-[13px] leading-5 text-heading">{children}</dd>
    </div>
  );
}

/**
 * A row of squares that fill one after another: a count made visible, such as
 * decimal places or reserve units. `labels` puts a character in each square.
 */
export function StepSquares({ count, filled, tint, index, labels, className }: { count: number; filled: number | boolean[]; tint: string; index?: number; labels?: string[]; className?: string }) {
  const delay = entranceDelay(index);
  const on = (i: number) => (typeof filled === "number" ? i < filled : filled[i] === true);
  return (
    <div className={cn("flex gap-1", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <motion.span
          key={i}
          className={cn("grid h-4 min-w-0 flex-1 place-items-center rounded-[4px] font-mono text-[10px] leading-none font-semibold", on(i) ? "text-heading" : "bg-fill-secondary text-tertiary")}
          // A square with a character in it is text: a tint keeps it readable; an empty one takes the full colour.
          style={on(i) ? { background: labels ? `color-mix(in srgb, ${tint} 30%, transparent)` : tint } : undefined}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: delay + i * 0.03, duration: 0.2, ease: "easeOut" }}
        >
          {labels?.[i]}
        </motion.span>
      ))}
    </div>
  );
}

/** A quiet pill with a coloured dot: a state said in neutral text, so it reads on any tint in both themes. */
export function DotPill({ tint, children, className }: { tint: string; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-fill-tertiary px-2 text-[11px] font-semibold whitespace-nowrap text-secondary", className)}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: tint }} />
      {children}
    </span>
  );
}
