"use client";

// Shared pieces for the explorer's widgets. They follow the Panora authoring
// guide: one hero figure, one visual, a small meta row; iOS colours for data,
// antd tokens for neutrals; hairline dividers; rolling digits for live figures.
import { ArrowRight16Regular } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { type ComponentProps, type CSSProperties, type ReactNode, useId } from "react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { ENTRANCE_MAX_STEPS, ENTRANCE_STEP } from "@/motion/widget";
import { AnimatedNumber } from "@/motion/animated-number";
import { cn } from "@/registry/antuikit/lib/utils";

/** The hero figure of a small or medium widget. */
export const HERO = "text-[28px] leading-none font-semibold tracking-tight text-heading";

/**
 * One reading of a success rate (0-100) for every gauge and chip: green from
 * 85%, orange from 65%, red below; neutral when unknown.
 */
export const successTint = (rate: number | null) =>
  rate === null ? "var(--ant-color-text-quaternary)" : rate >= 85 ? "var(--ios-green)" : rate >= 65 ? "var(--ios-orange)" : "var(--ios-red)";
export const successTone = (rate: number | null) =>
  rate === null ? "bg-fill-tertiary text-secondary" : rate >= 85 ? "bg-ios-green/15 text-ios-green" : rate >= 65 ? "bg-ios-orange/15 text-ios-orange" : "bg-ios-red/15 text-ios-red";
/** The unit beside a hero figure. */
export const UNIT = "text-[12px] font-medium text-tertiary";
/** The one-line note under a hero figure. */
export const META = "truncate text-[11px] leading-[18px] text-tertiary tabular";
/** Rings, bars and lines start as the shell lands, staggered by cell like the shell itself. */
export const entranceDelay = (index = 0) => 0.1 + Math.min(index, ENTRANCE_MAX_STEPS) * ENTRANCE_STEP;

/** Catmull-Rom through the points, as cubic Béziers, so a line stays smooth while it morphs. */
export function smoothPath(points: [number, number][]) {
  let d = `M${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i],
      p1 = points[i],
      p2 = points[i + 1],
      p3 = points[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(2)} ${c1[1].toFixed(2)} ${c2[0].toFixed(2)} ${c2[1].toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

/**
 * An edge-to-edge sparkline at the foot of a widget: a gradient under a line,
 * with a dot on the newest point. Gaps in `values` stay gaps. The line is
 * redrawn, not morphed: on a sliding window a morph moves every vertex to its
 * neighbour's value, which reads as the whole line shivering on each update.
 */
export function Spark({
  values,
  tint = "var(--ios-blue)",
  index,
  height = 64,
  live = true,
  className,
}: {
  values: (number | null)[];
  tint?: string;
  index?: number;
  height?: number;
  live?: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const present = values.filter((value): value is number => value !== null);
  if (present.length < 2) return <div aria-hidden className={cn("-mx-4 -mb-4 mt-auto", className)} style={{ height }} />;
  const W = 100,
    H = 48,
    XMAX = 97;
  const low = Math.min(...present),
    span = Math.max(...present) - low || 1;
  const points: [number, number][] = [];
  values.forEach((value, i) => {
    if (value !== null) points.push([(i / (values.length - 1)) * XMAX, H - 5 - ((value - low) / span) * (H - 12)]);
  });
  const line = smoothPath(points),
    last = points[points.length - 1];
  const area = `${line} L${last[0]} ${H} L${points[0][0]} ${H} Z`;
  return (
    <div aria-hidden className={cn("relative -mx-4 -mb-4 mt-auto", className)} style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <defs>
          <linearGradient id={`spark-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={tint} stopOpacity={0.32} />
            <stop offset="100%" stopColor={tint} stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#spark-${uid})`} />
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
      </svg>
      {live && (
        <span
          className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${last[0]}%`, top: `${(last[1] / H) * 100}%`, background: tint, boxShadow: `0 0 0 3px color-mix(in oklab, ${tint} 24%, transparent)` }}
        />
      )}
    </div>
  );
}

/** A soft change pill: green up, red down. `value` is a percentage. */
export function ChangePill({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[11px] font-semibold", value >= 0 ? "bg-ios-green/15 text-ios-green" : "bg-ios-red/15 text-ios-red", className)}>
      <AnimatedNumber value={value / 100} format={{ style: "percent", maximumFractionDigits: 1, signDisplay: "always" }} />
    </span>
  );
}

const TONE = {
  green: { dot: "bg-ios-green", pill: "bg-ios-green/15 text-ios-green" },
  yellow: { dot: "bg-ios-yellow", pill: "bg-ios-yellow/15 text-ios-yellow" },
  red: { dot: "bg-ios-red", pill: "bg-ios-red/15 text-ios-red" },
  blue: { dot: "bg-ios-blue", pill: "bg-ios-blue/15 text-ios-blue" },
  neutral: { dot: "bg-[var(--ant-color-text-tertiary)]", pill: "bg-fill-tertiary text-secondary" },
} as const;
export type Tone = keyof typeof TONE;

/** A status pill with a dot; the dot wears a soft ring while the state is live. */
export function StatusPill({ tone, live = false, children, className }: { tone: Tone; live?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap", TONE[tone].pill, className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", TONE[tone].dot, live && "shadow-[0_0_0_2.5px_color-mix(in_oklab,currentColor_28%,transparent)]")} />
      {children}
    </span>
  );
}

/**
 * Marks a widget designed ahead of the Orion API: its figures are sample data,
 * not chain data. Every preview widget carries this pill in its header and
 * names its requirement in `docs/ORION-DATA-REQUIREMENTS.md`; its data lives in
 * `src/lib/preview/` and is never mixed into a live widget.
 */
export function PreviewPill({ requirement, className }: { requirement: string; className?: string }) {
  return (
    <span
      data-preview={requirement}
      title={`Sample data, not chain data. Waiting for its data source: requirement ${requirement} in docs/ORION-DATA-REQUIREMENTS.md.`}
      className={cn("inline-flex h-5 shrink-0 items-center rounded-full border-[0.5px] border-dashed border-ios-orange/70 px-1.5 text-[10px] font-semibold tracking-wide text-ios-orange uppercase", className)}
    >
      Preview<span className="sr-only">: sample data, requirement {requirement}</span>
    </span>
  );
}

/** The round "open" control in a widget header: a real link, 24px, with a 32px touch area. */
export function OpenLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <NavigationLink
      href={href}
      aria-label={label}
      title={label}
      className={cn(
        "relative grid size-6 shrink-0 place-items-center rounded-full bg-fill-tertiary text-secondary outline-none transition-colors duration-mid after:absolute after:-inset-1 hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue",
        className,
      )}
    >
      <ArrowRight16Regular />
    </NavigationLink>
  );
}

/** A placeholder block inside a widget while its figure loads. */
export function Placeholder({ className }: { className?: string }) {
  return <span aria-hidden className={cn("skeleton block rounded-md", className)} />;
}

/**
 * A widget surface that is not a grid cell: it spans the page and grows with
 * its content, for tables and long records. It plays the shell's entrance.
 */
export function Sheet({ index = 0, className, style, children, ...props }: ComponentProps<"section"> & { index?: number }) {
  return (
    // The shell's entrance, in CSS (`[data-entrance]` in globals.css) so a
    // server-rendered sheet is visible in the HTML.
    <section
      data-entrance=""
      className={cn("surface-widget min-w-0 overflow-hidden", className)}
      style={{ "--rise-step": Math.min(index, ENTRANCE_MAX_STEPS), ...style } as CSSProperties}
      {...props}
    >
      {children}
    </section>
  );
}
