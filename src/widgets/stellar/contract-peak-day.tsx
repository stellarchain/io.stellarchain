"use client";

import { Trophy20Filled } from "@fluentui/react-icons";
import { Spark } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

const dayLabel = (key: string) => new Date(key + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Stellar · small. The busiest day for one contract in the selected range, over the range's daily calls as a line. Days that are not indexed stay gaps. */
export function ContractPeakDayWidget({ index, days, loading, period }: { index?: number; days: { date: string; calls: number | null }[]; loading: boolean; period: string }) {
  const peak = days.reduce<{ date: string; calls: number } | null>((best, day) => (day.calls !== null && (!best || day.calls > best.calls) ? { date: day.date, calls: day.calls } : best), null);
  return (
    <FigureTile
      index={index}
      label="Busiest day"
      icon={<Trophy20Filled />}
      tint="var(--ios-pink)"
      title="Peak day"
      subtitle={period}
      figure={reading(peak?.calls, loading, "No calls indexed in this range")}
      format={{ notation: "compact", maximumFractionDigits: 2 }}
      note={peak ? `calls on ${dayLabel(peak.date)}` : "Loading daily history…"}
      tight
    >
      <Spark values={days.map((day) => day.calls)} tint="var(--ios-pink)" index={index} height={52} live={false} />
    </FigureTile>
  );
}
