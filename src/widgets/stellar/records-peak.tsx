"use client";

import { Fire20Filled } from "@fluentui/react-icons";
import type { activityOverviewModel, ActivitySection } from "@/lib/activity-overview";
import { formatExactCount } from "@/lib/analytics-aggregates";
import type { WidgetSize } from "@/motion/widget";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { BarStrip } from "./_records-parts";
import { recordsDayLabel } from "./_records-parts";

type Model = ReturnType<typeof activityOverviewModel>;

/** Stellar · small or medium. The period's busiest UTC day: its exact count, its date, and the daily bars with that day lit. */
export function RecordsPeakWidget({ index, section, model, loading, size = "medium", long }: { index?: number; section: ActivitySection; model: Model; loading: boolean; size?: Extract<WidgetSize, "small" | "medium">; long: boolean }) {
  const values = model.points.map((point) => point.value);
  const at = model.peak ? model.points.findIndex((point) => point.date === model.peak!.date) : null;
  return (
    <Widget size={size} index={index} label="Busiest day">
      <WidgetHeader icon={<Fire20Filled />} tint="var(--ios-orange)" title="Busiest day" subtitle={model.peak ? recordsDayLabel(model.peak.date, long) + " · UTC" : "Complete period required"} />
      <div className="mt-2.5 flex items-baseline gap-2">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : !model.peak ? (
          <span className={HERO}>—</span>
        ) : (
          <span title={formatExactCount(model.peak.value)}>
            <AnimatedNumber value={Number(model.peak.value)} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />
          </span>
        )}
        {size === "medium" && <span className="text-[12px] text-tertiary">{section}</span>}
      </div>
      {size === "medium" && <p className={META}>{model.peak ? formatExactCount(model.peak.value) + " exact" : loading ? "Loading the period…" : "A complete period is needed to name a peak"}</p>}
      <BarStrip values={values} tint="var(--ios-orange)" highlight={at === -1 ? null : at} index={index} className={size === "medium" ? "mt-auto h-11" : "mt-auto h-14"} />
    </Widget>
  );
}
