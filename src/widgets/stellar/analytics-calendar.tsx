"use client";

import { CalendarLtr20Filled } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, Placeholder } from "./_parts";
import { HeatLegend, heatColor, heatSteps, metricText, shortDay } from "./_analytics-parts";

type Day = { date: string; value: number | null };
/** 53 whole weeks. */
const YEAR = 371;
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Monday-first weekday of a UTC day. */
const weekday = (date: string) => (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7;

/** Stellar · large. Every day of the selected period as a heat grid: a month reads as a calendar, a longer period as weeks in columns. Hover or focus a day to read it in the hero, press to select it; arrow keys move between days. */
export function AnalyticsCalendarWidget({
  index,
  days: period,
  selected,
  unit,
  loading,
  className,
  onDay,
}: {
  index?: number;
  days: Day[];
  /** The day highlighted on the page, if any. */
  selected: string;
  unit: string;
  loading: boolean;
  className?: string;
  onDay: (day: string) => void;
}) {
  // A year of days is what the cell can show and scroll; longer periods keep their newest year.
  const capped = period.length > YEAR;
  const days = useMemo(() => (capped ? period.slice(-YEAR) : period), [capped, period]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState("");
  const [entered, setEntered] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const delay = entranceDelay(index);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntered(true), (delay + 1) * 1000);
    return () => window.clearTimeout(timer);
  }, [delay]);
  // A long period scrolls sideways: open it on its newest weeks.
  useEffect(() => {
    if (grid.current) grid.current.scrollLeft = grid.current.scrollWidth;
  }, [days.length]);

  const present = days.filter((day) => day.value !== null);
  const steps = useMemo(() => heatSteps(days.map((day) => day.value)), [days]);
  const reading = days.find((day) => day.date === (hovered ?? selected)) ?? null;
  // Up to six weeks reads as a calendar; beyond that, weeks become columns.
  const calendar = days.length <= 42;
  const lead = days.length ? weekday(days[0].date) : 0;
  const weeks = Math.ceil((lead + days.length) / 7);
  const tabStop = focused || selected || days.at(-1)?.date;

  const move = (event: React.KeyboardEvent<HTMLButtonElement>, at: number) => {
    const across = calendar ? 1 : 7,
      down = calendar ? 7 : 1;
    const offset = ({ ArrowLeft: -across, ArrowRight: across, ArrowUp: -down, ArrowDown: down } as Record<string, number>)[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const next = days[Math.max(0, Math.min(days.length - 1, at + offset))];
    setFocused(next.date);
    grid.current?.querySelector<HTMLButtonElement>(`[data-analytics-day="${next.date}"]`)?.focus();
  };
  const cell = (day: Day, at: number) => {
    const label = `${shortDay(day.date, true)} · ${day.value === null ? "Unavailable" : `${metricText(day.value, unit)} ${unit}`}`;
    const order = calendar ? Math.floor((lead + at) / 7) + ((lead + at) % 7) : Math.floor((lead + at) / 7);
    return (
      <motion.button
        key={day.date}
        type="button"
        data-analytics-day={day.date}
        aria-label={label}
        aria-pressed={selected === day.date}
        title={label}
        tabIndex={tabStop === day.date ? 0 : -1}
        onMouseEnter={() => setHovered(day.date)}
        onFocus={() => {
          setFocused(day.date);
          setHovered(day.date);
        }}
        onBlur={() => setHovered(null)}
        onClick={() => onDay(day.date)}
        onKeyDown={(event) => move(event, at)}
        style={{
          ...(calendar ? {} : { gridRow: ((lead + at) % 7) + 1, gridColumn: Math.floor((lead + at) / 7) + 1 }),
          ...(steps[at] === null ? {} : { background: heatColor(steps[at]!) }),
        }}
        className={cn(
          "relative grid min-h-0 min-w-0 cursor-pointer place-items-center rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-ios-blue",
          steps[at] === null && "bg-[repeating-linear-gradient(135deg,var(--ant-color-fill-secondary)_0_2px,transparent_2px_5px)] ring-1 ring-inset ring-[var(--ant-color-fill-secondary)]",
          selected === day.date && "ring-2 ring-inset ring-[var(--ant-color-text)]",
        )}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: hovered === day.date ? 1.12 : 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 44, delay: entered ? 0 : delay + Math.min(order, 40) * 0.012 }}
      >
        {calendar && (
          <span className={cn("text-[10px] leading-none font-medium tabular", (steps[at] ?? 0) >= 3 ? "text-white" : "text-secondary")}>{new Date(day.date + "T00:00:00Z").getUTCDate()}</span>
        )}
      </motion.button>
    );
  };

  return (
    <Widget size="large" index={index} label="Daily calendar" className={className}>
      <WidgetHeader icon={<CalendarLtr20Filled />} tint="var(--ios-blue)" title="Daily calendar" subtitle={capped ? `${unit} · newest 53 weeks of the period` : `${unit} · UTC days`} />
      <div className="mt-2.5 flex h-[26px] items-baseline justify-between gap-2 whitespace-nowrap">
        {loading ? <Placeholder className="h-5 w-24" /> : <span className="text-[20px] leading-none font-semibold tracking-tight text-heading tabular">{reading ? metricText(reading.value, unit) : `${present.length} / ${days.length}`}</span>}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={reading?.date ?? "all"} className="truncate text-[11px] text-tertiary" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}>
            {loading ? "Loading days…" : reading ? (reading.value === null ? `${shortDay(reading.date, true)} · unavailable` : shortDay(reading.date, true)) : "days with a complete value"}
          </motion.span>
        </AnimatePresence>
      </div>
      {loading || !days.length ? (
        <Placeholder className="mt-2 min-h-0 w-full flex-1 rounded-xl" />
      ) : calendar ? (
        <div className="mt-2 flex min-h-0 flex-1 flex-col gap-1" role="group" aria-label="Daily values in UTC. Arrow keys move between days; Enter selects the day.">
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] leading-none text-tertiary" aria-hidden>
            {WEEK.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <div ref={grid} className="grid min-h-0 flex-1 grid-cols-7 gap-1" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }} onMouseLeave={() => setHovered(null)}>
            {Array.from({ length: lead }, (_, i) => (
              <span key={`lead-${i}`} aria-hidden />
            ))}
            {days.map(cell)}
          </div>
        </div>
      ) : (
        <div className="mt-2 flex min-h-0 flex-1 gap-1.5" role="group" aria-label="Daily values in UTC, weeks in columns. Arrow keys move between days; Enter selects the day.">
          <div className="grid shrink-0 grid-rows-7 gap-[3px] text-[10px] leading-none text-tertiary" aria-hidden>
            {WEEK.map((name, i) => (
              <span key={name} className="flex items-center">
                {i % 2 === 0 ? name : ""}
              </span>
            ))}
          </div>
          <div
            ref={grid}
            className="grid min-h-0 min-w-0 flex-1 grid-rows-7 gap-[3px] overflow-x-auto overscroll-x-contain pb-0.5"
            style={{ gridTemplateColumns: `repeat(${weeks}, minmax(9px, 1fr))` }}
            onMouseLeave={() => setHovered(null)}
          >
            {days.map(cell)}
          </div>
        </div>
      )}
      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] leading-none text-tertiary">
        <span className="truncate">Shaded by rank · hatched = no data</span>
        <HeatLegend />
      </div>
    </Widget>
  );
}
