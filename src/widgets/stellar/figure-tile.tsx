"use client";

import type { Format } from "@number-flow/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader, type WidgetProps } from "@/motion/widget";
import { HERO, META, Placeholder, TIGHT_HIDE, UNIT } from "./_parts";

/** A figure is still loading, unavailable for a stated reason, or a value. Zero is a value. */
export type Reading<T> = { state: "loading" } | { state: "unavailable"; reason: string } | { state: "value"; value: T };

/**
 * A figure's reading from its source: loading while `loading`, then its value,
 * or unavailable for `reason` when the source gave none or no finite number.
 * A widget that keeps its last value through a refresh passes
 * `loading && value == null`.
 */
export function reading<T extends number | string>(value: T | null | undefined, loading: boolean, reason: string): Reading<T> {
  if (loading) return { state: "loading" };
  if (value === null || value === undefined || (typeof value === "number" && !Number.isFinite(value))) return { state: "unavailable", reason };
  return { state: "value", value };
}

/** Every state fills the 44px row that rolling digits take, so nothing below moves when the value lands. */
function Hero<T extends number | string>({ figure, format, draw }: { figure: Reading<T>; format?: Format; draw?: (value: T) => ReactNode }) {
  if (figure.state === "loading") return <Placeholder className="my-2 h-7 w-20" />;
  if (figure.state === "unavailable") return <span className={cn(HERO, "py-2")} title={figure.reason}>—</span>;
  if (draw) return draw(figure.value);
  if (typeof figure.value === "number") return <AnimatedNumber value={figure.value} format={format} className={HERO} />;
  return <span className={cn(HERO, "min-w-0 truncate py-2 tabular")}>{figure.value}</span>;
}

/**
 * Stellar · small. The repeated small widget: a header, one figure with its
 * unit and a note, then the widget's own foot. The figure is given as a
 * reading, so a read that failed or has not arrived draws a dash with its
 * reason or a placeholder, never a number.
 */
export function FigureTile<T extends number | string>({
  figure,
  format,
  draw,
  unit,
  note,
  tight,
  icon,
  tint,
  title,
  subtitle,
  extra,
  label,
  index,
  children,
  ...widget
}: {
  figure: Reading<T>;
  /** How a number rolls in. Text is shown as written. */
  format?: Format;
  /** Draws a value that is not a plain rolling number or text, in the same 44px row (rolling digits fill it; text adds `py-2`). */
  draw?: (value: T) => ReactNode;
  /** Beside a value only. */
  unit?: ReactNode;
  /** The line under the figure. An unavailable figure states its reason there instead. */
  note?: ReactNode;
  /** Drops the note in the narrowest cells; an unavailable reason is still read out. */
  tight?: boolean;
  icon: ReactNode;
  tint: string;
  title: ReactNode;
  subtitle?: ReactNode;
  extra?: ReactNode;
  label: string;
  index?: number;
  /** The foot (a track, strip or legend), which sets its own `mt-auto`. */
  children?: ReactNode;
} & Omit<WidgetProps, "size" | "index" | "label" | "children">) {
  const unavailable = figure.state === "unavailable";
  const line = unavailable ? figure.reason : note;
  return (
    <Widget size="small" index={index} label={label} {...widget}>
      <WidgetHeader icon={icon} tint={tint} title={title} subtitle={subtitle} extra={extra} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1">
        <Hero figure={figure} format={format} draw={draw} />
        {figure.state === "value" && unit ? <span className={UNIT}>{unit}</span> : null}
      </div>
      {line ? (
        <p className={cn(META, tight && (unavailable ? "@max-[340px]:sr-only" : TIGHT_HIDE))} title={unavailable ? figure.reason : undefined}>
          {line}
        </p>
      ) : null}
      {children}
    </Widget>
  );
}
