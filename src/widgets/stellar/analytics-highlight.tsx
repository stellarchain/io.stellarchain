"use client";

import { ArrowCircleDown20Filled, ArrowCircleUp20Filled } from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { MetricNumber, MiniBars, SELECT_TITLE } from "./_analytics-parts";

/** Stellar · small. The highest or lowest period in the selection, marked on a strip of every period. Tap to highlight that period in the chart and the table. */
export function AnalyticsHighlightWidget({
  index,
  kind,
  label,
  value,
  exact,
  when,
  unit,
  values,
  marked,
  selected,
  loading,
  onSelect,
}: {
  index?: number;
  kind: "highest" | "lowest";
  /** "Highest day", "Lowest observed week"… */
  label: string;
  value: number | null;
  /** The exact figure, for the tooltip. */
  exact: string;
  /** The period in words, or that there is none. */
  when: string;
  unit: string;
  /** Every period's value, oldest first. */
  values: (number | null)[];
  /** Which of `values` this widget is about. */
  marked?: number;
  /** Whether that period is the one highlighted on the page. */
  selected: boolean;
  loading: boolean;
  onSelect?: () => void;
}) {
  const tint = kind === "highest" ? "var(--ios-green)" : "var(--ios-orange)";
  return (
    <Widget size="small" index={index} label={label} pressable={!!onSelect} onPress={onSelect} glow={selected ? { mode: "static", colors: [tint, tint], blur: 14 } : undefined} glowActive={selected}>
      <WidgetHeader
        icon={kind === "highest" ? <ArrowCircleUp20Filled /> : <ArrowCircleDown20Filled />}
        tint={tint}
        // The whole face selects; the title is the same action for keyboards and screen readers.
        title={
          onSelect ? (
            <button type="button" aria-pressed={selected} onClick={(event) => { event.stopPropagation(); onSelect(); }} className={SELECT_TITLE}>
              {label}
            </button>
          ) : (
            label
          )
        }
        subtitle={unit}
      />
      <div className="mt-2.5">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : (
          <span title={exact}>
            <MetricNumber value={value} unit={unit} className={HERO} />
          </span>
        )}
      </div>
      <p className={META}>{loading ? "Reading the period…" : when}</p>
      <MiniBars className="mt-auto" values={loading ? [] : values} marked={marked} tint={tint} index={index} />
    </Widget>
  );
}
