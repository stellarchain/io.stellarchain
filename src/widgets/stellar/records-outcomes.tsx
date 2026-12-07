"use client";

import { formatUtcDay } from "@/lib/date-format";
import { ErrorCircle20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import type { activityOverviewModel } from "@/lib/activity-overview";
import { formatCountPercentage, formatExactCount } from "@/lib/analytics-aggregates";
import { failedShareScale } from "@/lib/failed-share";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, META, OpenLink, Placeholder } from "./_parts";

type Model = ReturnType<typeof activityOverviewModel>;

/** Stellar · large. The failed share of each day's transactions as columns on one scale, with the period's failed share as the figure; hover or drag a day to read its exact outcome. */
export function RecordsOutcomesWidget({ index, model, failed, total, loading, long }: { index?: number; model: Model; failed?: string | null; total?: string | null; loading: boolean; long: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = model.points.map((point) => ({
    date: point.date,
    failedExact: point.failedExact,
    totalExact: point.exact,
    share: point.failed !== null && point.value ? point.failed / point.value : null,
  }));
  // The axis has a floor; the printed peak is the highest share a day measured.
  const { top, peak, peakIndex } = failedShareScale(days.map((day) => day.share));
  // The period's own share, as a reference line. Floating point is for the line's height only.
  const known = model.points.filter((point) => point.failed !== null && point.value);
  const mean = known.length ? known.reduce((sum, point) => sum + (point.failed ?? 0), 0) / known.reduce((sum, point) => sum + (point.value ?? 0), 0) : null;
  const day = hover === null ? null : days[hover];
  const overall = formatCountPercentage(failed, total);
  const scrub = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!days.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setHover(Math.min(days.length - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * days.length))));
  };
  return (
    <Widget size="large" index={index} label="Failed share by day">
      <WidgetHeader
        icon={<ErrorCircle20Filled />}
        tint="var(--ios-red)"
        title={<h2>Failed share</h2>}
        subtitle="Failed / all transactions, per UTC day"
        extra={<OpenLink href="/transactions?result=failed" label="Open failed transactions" />}
      />
      <div className="mt-3 flex items-baseline gap-2">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : (
          <span className="text-[28px] leading-none font-semibold tracking-tight text-heading tabular">{day ? (day.share === null ? "—" : (day.share * 100).toFixed(2) + "%") : overall}</span>
        )}
        <span className="text-[12px] text-tertiary">{day ? formatUtcDay(day.date, long) + " · UTC" : "of the period failed"}</span>
      </div>
      <p className={META}>
        {day
          ? day.failedExact !== null && day.totalExact !== null
            ? `${formatExactCount(day.failedExact)} failed of ${formatExactCount(day.totalExact)}`
            : "No complete observation for this day"
          : failed != null && total != null
            ? `${formatExactCount(failed)} failed of ${formatExactCount(total)}`
            : loading
              ? "Loading the period…"
              : "Complete period required"}
      </p>
      <div
        className="relative mt-3 flex min-h-0 flex-1 touch-pan-y items-end gap-[2px]"
        onPointerMove={scrub}
        onPointerDown={scrub}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Failed share of transactions for each of ${days.length} UTC days. Missing days are gaps.`}
      >
        {days.map((item, i) => (
          <motion.span
            key={item.date}
            className="min-w-0 flex-1 origin-bottom rounded-t-[3px] transition-colors duration-200"
            style={{
              height: item.share === null ? "4%" : `${Math.max(3, (item.share / top) * 100)}%`,
              // The peak day and the day under the pointer are lit; the rest stay quiet.
              background: item.share === null ? "var(--ant-color-fill-tertiary)" : (hover === null ? i === peakIndex : hover === i) ? "var(--ios-red)" : "color-mix(in oklab, var(--ios-red) 38%, var(--widget-surface))",
            }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: entranceDelay(index) + Math.min(i, 60) * 0.006, type: "spring", stiffness: 260, damping: 26 }}
          />
        ))}
        {mean !== null && <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--ant-color-text-tertiary)]" style={{ bottom: `${Math.min(100, (mean / top) * 100)}%` }} />}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] leading-none text-tertiary tabular">
        <span>{days[0] ? formatUtcDay(days[0].date, long) : ""}</span>
        <span>{peak === null ? "no complete day" : `peak ${(peak * 100).toFixed(1)}% · dashed line is the period`}</span>
        <span>{days.length ? formatUtcDay(days[days.length - 1].date, long) : ""}</span>
      </div>
    </Widget>
  );
}
