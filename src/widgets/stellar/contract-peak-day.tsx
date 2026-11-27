"use client";

import { Trophy20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, Spark } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const dayLabel = (key: string) => new Date(key + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Stellar · small. The busiest day for one contract in the selected range, over the range's daily calls as a line. Days that are not indexed stay gaps. */
export function ContractPeakDayWidget({ index, days, loading, period }: { index?: number; days: { date: string; calls: number | null }[]; loading: boolean; period: string }) {
  const peak = days.reduce<{ date: string; calls: number } | null>((best, day) => (day.calls !== null && (!best || day.calls > best.calls) ? { date: day.date, calls: day.calls } : best), null);
  return (
    <Widget size="small" index={index} label="Busiest day">
      <WidgetHeader icon={<Trophy20Filled />} tint="var(--ios-pink)" title="Peak day" subtitle={period} />
      <div className="mt-2.5">
        {loading ? <Placeholder className="h-7 w-20" /> : peak ? <AnimatedNumber value={peak.calls} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} /> : <span className={HERO}>—</span>}
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>{peak ? `calls on ${dayLabel(peak.date)}` : loading ? "Loading daily history…" : "No calls indexed in this range"}</p>
      <Spark values={days.map((day) => day.calls)} tint="var(--ios-pink)" index={index} height={52} live={false} />
    </Widget>
  );
}
