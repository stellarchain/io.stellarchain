"use client";

// Shared pieces for the analytics, search and watchlist widgets.
import {
  ArrowSwap20Filled,
  Code20Filled,
  CoinMultiple20Filled,
  Cube20Filled,
  DataBarVertical20Filled,
  DataTrending20Filled,
  Drop20Filled,
  Flash20Filled,
  Gift20Filled,
  Layer20Filled,
  Money20Filled,
  Payment20Filled,
  People20Filled,
  Person20Filled,
  Pulse20Filled,
  Receipt20Filled,
} from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

/** A widget title that is also its select action: it reads as the title and focuses like a control. */
export const SELECT_TITLE = "-my-[5px] block max-w-full cursor-pointer truncate rounded-sm py-[5px] text-left font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ios-blue";

/** A UTC day as "25 Nov", or "25 Nov 2026" with `year`. */
export const shortDay = (date: string, year = false) =>
  new Date(date.length === 10 ? date + "T00:00:00Z" : date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

/** The chip each analytics category wears, so a metric is recognisable by colour. */
const CATEGORY: Record<string, { icon: ReactNode; tint: string }> = {
  accounts: { icon: <People20Filled />, tint: "var(--ios-teal)" },
  payments: { icon: <Payment20Filled />, tint: "var(--ios-blue)" },
  transactions: { icon: <Receipt20Filled />, tint: "var(--ios-indigo)" },
  ledgers: { icon: <Layer20Filled />, tint: "var(--ios-yellow)" },
  network: { icon: <Pulse20Filled />, tint: "var(--ios-orange)" },
  fees: { icon: <Money20Filled />, tint: "var(--ios-pink)" },
  assets: { icon: <CoinMultiple20Filled />, tint: "var(--ios-green)" },
  markets: { icon: <DataTrending20Filled />, tint: "var(--ios-mint)" },
  contracts: { icon: <Code20Filled />, tint: "var(--ios-purple)" },
};
export const categoryChip = (category: string) => CATEGORY[category] ?? { icon: <DataBarVertical20Filled />, tint: "var(--ios-blue)" };

/** The chip each kind of chain record wears. */
const KIND: Record<string, { icon: ReactNode; tint: string; label: string }> = {
  account: { icon: <Person20Filled />, tint: "var(--ios-teal)", label: "Account" },
  asset: { icon: <CoinMultiple20Filled />, tint: "var(--ios-green)", label: "Asset" },
  contract: { icon: <Code20Filled />, tint: "var(--ios-purple)", label: "Contract" },
  "muxed contract": { icon: <Code20Filled />, tint: "var(--ios-purple)", label: "Muxed contract" },
  transaction: { icon: <ArrowSwap20Filled />, tint: "var(--ios-blue)", label: "Transaction" },
  ledger: { icon: <Cube20Filled />, tint: "var(--ios-yellow)", label: "Ledger" },
  operation: { icon: <Flash20Filled />, tint: "var(--ios-orange)", label: "Operation" },
  pool: { icon: <Drop20Filled />, tint: "var(--ios-mint)", label: "Liquidity pool" },
  claimable: { icon: <Gift20Filled />, tint: "var(--ios-pink)", label: "Claimable balance" },
};
export const kindChip = (kind: string) => KIND[kind] ?? { icon: <Cube20Filled />, tint: "var(--ios-blue)", label: kind };

/** A small round kind chip for list rows: the header chip at row scale. */
export function KindGlyph({ kind, className }: { kind: string; className?: string }) {
  const chip = kindChip(kind);
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[15px] text-white", className)} style={{ background: `color-mix(in oklab, ${chip.tint}, black 18%)` }}>
      {chip.icon}
    </span>
  );
}

/** How a metric value reads in words: ratios as percentages, the rest compact. */
export function metricText(value: number | null, unit: string) {
  if (value === null || !Number.isFinite(value)) return "—";
  if (unit === "ratio") return `${(value * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  if (unit === "price" || (value !== 0 && Math.abs(value) < 0.01)) return value.toLocaleString("en-US", { maximumSignificantDigits: 4 });
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value);
}

/** A metric value as rolling digits, in the same form as `metricText`. */
export function MetricNumber({ value, unit, className }: { value: number | null; unit: string; className?: string }) {
  if (value === null || !Number.isFinite(value)) return <span className={className}>—</span>;
  const format =
    unit === "ratio"
      ? ({ style: "percent", maximumFractionDigits: 2 } as const)
      : unit === "price" || (value !== 0 && Math.abs(value) < 0.01)
        ? ({ maximumSignificantDigits: 4 } as const)
        : ({ notation: "compact", maximumFractionDigits: 2 } as const);
  return <AnimatedNumber value={value} format={format} className={className} />;
}

/**
 * A strip of bars that rise with a spring. One bar can be marked: it takes the
 * full tint while the rest sit back. Missing values keep their slot as a stub.
 */
export function MiniBars({
  values,
  marked,
  tint = "var(--ios-blue)",
  index,
  className,
}: {
  values: (number | null)[];
  marked?: number;
  tint?: string;
  index?: number;
  className?: string;
}) {
  const max = Math.max(0, ...values.map((value) => value ?? 0)) || 1;
  // Long periods are sampled down to a strip that still fits a small cell.
  const step = Math.max(1, Math.ceil(values.length / 40));
  const bars = values.reduce<{ value: number | null; marked: boolean }[]>((out, value, i) => {
    if (i % step === 0) out.push({ value, marked: false });
    const bar = out[out.length - 1];
    if (value !== null) bar.value = Math.max(bar.value ?? 0, value);
    if (i === marked) bar.marked = true;
    return out;
  }, []);
  return (
    <div aria-hidden className={cn("flex h-10 items-end gap-[2px]", className)}>
      {bars.map((bar, i) => (
        <motion.span
          key={i}
          className="min-w-0 flex-1 origin-bottom rounded-[2px]"
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: entranceDelay(index) + i * 0.008, type: "spring", stiffness: 260, damping: 26 }}
          style={{
            // A gap and a zero both read as an empty slot: a neutral stub, never a tinted bar.
            height: !bar.value ? "6%" : `${Math.max(8, (bar.value / max) * 100)}%`,
            background: !bar.value ? "var(--ant-color-fill-secondary)" : tint,
            opacity: marked === undefined || bar.marked ? 1 : 0.3,
          }}
        />
      ))}
    </div>
  );
}

/** A ring that fills to `fraction` with a spring; its children sit in the middle. */
export function Ring({
  fraction,
  tint = "var(--ios-green)",
  size = 76,
  index,
  children,
  className,
}: {
  fraction: number | null;
  tint?: string;
  size?: number;
  index?: number;
  children?: ReactNode;
  className?: string;
}) {
  const R = 30,
    C = 2 * Math.PI * R;
  const value = fraction === null || !Number.isFinite(fraction) ? 0 : Math.min(1, Math.max(0, fraction));
  return (
    <div className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={R} fill="none" strokeWidth="6" className="stroke-fill-secondary" />
        <motion.circle
          cx="36"
          cy="36"
          r={R}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          stroke={tint}
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: C * (1 - value) }}
          transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
        />
      </svg>
      <span className="relative">{children}</span>
    </div>
  );
}

/** A horizontal bar that grows to `fraction` of its track. */
export function TrackBar({ fraction, tint, index, order = 0, className }: { fraction: number; tint: string; index?: number; order?: number; className?: string }) {
  return (
    <div aria-hidden className={cn("h-1.5 overflow-hidden rounded-full bg-fill-secondary", className)}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: tint }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(0, fraction * 100))}%` }}
        transition={{ delay: entranceDelay(index) + order * 0.06, type: "spring", stiffness: 90, damping: 20 }}
      />
    </div>
  );
}

/** Labelled bars under one another, each growing to its share of the widest. */
export function BarRows({ rows, index, className }: { rows: { label: string; value: string; fraction: number | null; tint: string }[]; index?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {rows.map((row, order) => (
        <div key={row.label} className="flex items-center gap-2">
          <span className="w-9 shrink-0 text-[10px] leading-none text-tertiary">{row.label}</span>
          <TrackBar className="min-w-0 flex-1" fraction={row.fraction ?? 0} tint={row.tint} index={index} order={order} />
          <span className="min-w-11 shrink-0 text-right text-[10px] leading-none text-secondary tabular">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

/** One bar split into named parts; the parts grow with a spring and the caption gives each its share. */
export function SplitBar({ parts, index, empty, className }: { parts: { label: string; value: number | null; tint: string }[]; index?: number; /** What the caption says when there is nothing to split. */ empty?: string; className?: string }) {
  const known = parts.every((part) => part.value !== null);
  const total = known ? parts.reduce((sum, part) => sum + part.value!, 0) : 0;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div aria-hidden className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-fill-secondary">
        {total > 0 &&
          parts.map((part, i) => (
            <motion.span
              key={part.label}
              className="h-full basis-0"
              style={{ background: part.tint }}
              initial={{ flexGrow: 0 }}
              animate={{ flexGrow: part.value! / total }}
              transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 90, damping: 20 }}
            />
          ))}
      </div>
      {/* A small cell names two parts; a third and later ones keep their segment without a caption. */}
      <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
        {total === 0 && empty && <span className="truncate">{empty}</span>}
        {!(total === 0 && empty) && parts.slice(0, 2).map((part) => (
          <span key={part.label} className="inline-flex min-w-0 items-center gap-1">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: part.tint }} />
            <span className="truncate">
              {part.label} {total > 0 ? `${((part.value! / total) * 100).toLocaleString("en-US", { maximumFractionDigits: parts.length > 2 || part.value! / total >= 0.1 ? 0 : 1 })}%` : "—"}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The five shades of a heat grid, quietest first, as a share of the series colour. */
export const HEAT = [18, 36, 56, 78, 100];
/**
 * Which shade each value takes: its rank among the distinct known values, so a
 * single outlier cannot flatten every other cell into one shade.
 */
export function heatSteps(values: (number | null)[]): (number | null)[] {
  const sorted = [...new Set(values.filter((value): value is number => value !== null))].sort((a, b) => a - b);
  const last = HEAT.length - 1;
  return values.map((value) => (value === null ? null : sorted.length < 2 ? Math.floor(last / 2) : Math.min(last, Math.floor((sorted.indexOf(value) / (sorted.length - 1)) * HEAT.length))));
}
/** A heat shade as a colour over the widget surface. */
export const heatColor = (step: number, tint = "var(--ios-blue)") => `color-mix(in oklch, ${tint} ${HEAT[step]}%, var(--widget-surface))`;

/** The scale under a heat grid. */
export function HeatLegend({ low = "Less", high = "More", tint }: { low?: string; high?: string; tint?: string }) {
  return (
    <span className="flex shrink-0 items-center gap-1 text-[10px] leading-none text-tertiary" aria-hidden>
      {low}
      {HEAT.map((_, step) => (
        <span key={step} className="size-2 rounded-[2px]" style={{ background: heatColor(step, tint) }} />
      ))}
      {high}
    </span>
  );
}
