"use client";

import { CalendarDay20Filled } from "@fluentui/react-icons";
import type { activityOverviewModel, ActivitySection } from "@/lib/activity-overview";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { BarStrip } from "./_records-parts";

type Model = ReturnType<typeof activityOverviewModel>;

/** Stellar · small. The mean per completed UTC day, over the daily bars with the mean drawn across them; days above the mean stand out. */
export function RecordsDailyMeanWidget({ index, section, model, loading }: { index?: number; section: ActivitySection; model: Model; loading: boolean }) {
  const mean = model.average === null ? null : Number(model.average);
  const values = model.points.map((point) => point.value);
  // At most 45 bars keep each one readable in a 164px cell.
  const step = Math.max(1, Math.ceil(values.length / 45));
  const bars = step === 1 ? values : Array.from({ length: Math.ceil(values.length / step) }, (_, i) => {
    const slice = values.slice(i * step, (i + 1) * step).filter((value): value is number => value !== null);
    return slice.length ? slice.reduce((sum, value) => sum + value, 0) / slice.length : null;
  });
  const max = Math.max(1, ...bars.map((value) => value ?? 0));
  return (
    <Widget size="small" index={index} label={`${section} per day`}>
      <WidgetHeader icon={<CalendarDay20Filled />} tint="var(--ios-indigo)" title="Per day" subtitle="Mean · UTC days" />
      <div className="mt-2.5">
        {loading ? <Placeholder className="h-7 w-24" /> : mean === null ? <span className={HERO}>—</span> : <AnimatedNumber value={mean} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      </div>
      <p className={META}>{mean === null && !loading ? "Complete period required" : `${section} / complete day`}</p>
      <div className="relative mt-auto">
        <BarStrip values={bars} tint="var(--ios-indigo)" index={index} className="h-12" />
        {mean !== null && <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--ant-color-text-tertiary)]" style={{ bottom: `${Math.min(100, (mean / max) * 100)}%` }} />}
      </div>
    </Widget>
  );
}
