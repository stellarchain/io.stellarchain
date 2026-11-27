"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, Placeholder } from "./_parts";
import { SELECT_TITLE, metricText } from "./_analytics-parts";

/** Stellar · medium. The biggest move between two neighbouring periods: the change as rolling digits beside the two periods as columns that rise with a spring. Tap to highlight the later period. */
export function AnalyticsMoveWidget({
  index,
  label,
  change,
  before,
  after,
  unit,
  note,
  selected,
  loading,
  onSelect,
}: {
  index?: number;
  /** "Biggest day-to-day change"… */
  label: string;
  change: number | null;
  before: { when: string; value: number | null } | null;
  after: { when: string; value: number | null } | null;
  unit: string;
  /** What is excluded or missing, when something is. */
  note?: string;
  selected: boolean;
  loading: boolean;
  onSelect?: () => void;
}) {
  const known = change !== null && !!before && !!after;
  const up = known && change! >= 0;
  const top = Math.max(before?.value ?? 0, after?.value ?? 0) || 1;
  const tint = up ? "var(--ios-green)" : "var(--ios-red)";
  const column = (point: { when: string; value: number | null } | null, order: number, fill: string) => (
    <div className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
      <span className="text-[10px] leading-none font-medium text-secondary tabular">{loading || !point ? "—" : metricText(point.value, unit)}</span>
      <motion.span
        className="w-full origin-bottom rounded-[5px]"
        style={{ background: fill, height: `${loading || !point || point.value === null ? 6 : Math.max(10, (point.value / top) * 62)}%` }}
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ delay: entranceDelay(index) + order * 0.08, type: "spring", stiffness: 220, damping: 24 }}
      />
      <span className="max-w-full truncate text-[10px] leading-none text-tertiary">{loading || !point ? "…" : point.when}</span>
    </div>
  );
  return (
    <Widget size="medium" index={index} label={label} pressable={!!onSelect && known} onPress={known ? onSelect : undefined} glow={selected ? { mode: "static", colors: [tint, tint], blur: 14 } : undefined} glowActive={selected}>
      <WidgetHeader
        icon={<ArrowSwap20Filled />}
        tint={known ? tint : "var(--ios-indigo)"}
        // The whole face selects; the title is the same action for keyboards and screen readers.
        title={
          onSelect && known ? (
            <button type="button" aria-pressed={selected} onClick={(event) => { event.stopPropagation(); onSelect(); }} className={SELECT_TITLE}>
              {label}
            </button>
          ) : (
            label
          )
        }
        subtitle={unit}
      />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="flex min-w-0 flex-1 flex-col">
          {loading ? (
            <Placeholder className="h-7 w-24" />
          ) : known ? (
            <AnimatedNumber value={change! / 100} format={{ style: "percent", maximumFractionDigits: 2, signDisplay: "always" }} className={cn(HERO, up ? "text-ios-green" : "text-ios-red")} />
          ) : (
            <span className={HERO}>—</span>
          )}
          <p className={cn(META, "mt-1")}>{loading ? "Reading the period…" : known ? `${before!.when} → ${after!.when}` : "No two complete neighbouring periods"}</p>
          {note && !loading && <p className="mt-auto line-clamp-2 text-[10px] leading-[13px] text-tertiary">{note}</p>}
        </div>
        <div className="flex h-full w-[42%] max-w-[168px] shrink-0 items-end gap-2" aria-hidden>
          {column(before, 0, "var(--ant-color-fill)")}
          {column(after, 1, known ? tint : "var(--ant-color-fill)")}
        </div>
      </div>
    </Widget>
  );
}
