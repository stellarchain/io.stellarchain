"use client";

import { CalendarLtr20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import type { AnalyticsAggregate } from "@/lib/analytics-aggregates";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";
import { WEEK } from "./records-busy-hours";

type Hours = Extract<AnalyticsAggregate, { kind: "hours" }>;
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });

/** Stellar · medium. Mean operations per hour for each weekday, from the same hourly observations as the heat grid; the busiest weekday is lit, and hovering a bar reads that day. */
export function RecordsWeekdaysWidget({ index, data, loading }: { index?: number; data?: Hours; loading: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = WEEK.map((_, weekday) => {
    const means = (data?.cells ?? [])
      .slice(weekday * 24, weekday * 24 + 24)
      .map((cell) => cell.mean_count_per_hour)
      .filter((mean): mean is string => mean !== null)
      .map(Number);
    return means.length ? means.reduce((sum, mean) => sum + mean, 0) / means.length : null;
  });
  const max = Math.max(1, ...days.map((value) => value ?? 0));
  const busiest = days.reduce<number | null>((best, value, i) => (value !== null && (best === null || value > (days[best] ?? -1)) ? i : best), null);
  const at = hover ?? busiest;
  return (
    <Widget size="medium" index={index} label="Operations by weekday">
      <WidgetHeader icon={<CalendarLtr20Filled />} tint="var(--ios-yellow)" title="By weekday" subtitle="Mean operations per covered hour" />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-24" /> : <span className={cn(HERO, "tabular")}>{at === null || days[at] === null ? "—" : compactNumber.format(days[at]!)}</span>}
        <span className={UNIT}>/ hour</span>
      </div>
      <p className={META}>{at === null ? (loading ? "Loading hourly observations…" : "No complete observations") : `${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][at]}${hover === null ? " · busiest weekday" : ""}`}</p>
      <div className="@container mt-auto grid h-12 grid-cols-7 items-end gap-1.5" onMouseLeave={() => setHover(null)}>
        {days.map((value, i) => (
          <div key={WEEK[i]} className="flex h-full min-w-0 flex-col justify-end gap-1" onMouseEnter={() => setHover(i)}>
            <motion.span
              className="block w-full origin-bottom rounded-[4px]"
              style={{ height: value === null ? "10%" : `${Math.max(10, (value / max) * 100)}%`, background: value === null ? "var(--ant-color-fill-tertiary)" : "var(--ios-yellow)", opacity: at === i || value === null ? 1 : 0.4 }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: entranceDelay(index) + i * 0.04, type: "spring", stiffness: 260, damping: 26 }}
            />
            <span className="text-center text-[11px] leading-none text-tertiary"><span className="@min-[17rem]:hidden">{WEEK[i][0]}</span><span className="hidden @min-[17rem]:inline">{WEEK[i]}</span></span>
          </div>
        ))}
      </div>
    </Widget>
  );
}
