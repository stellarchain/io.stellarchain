"use client";

import { NumberSymbol20Filled } from "@fluentui/react-icons";
import type { activityOverviewModel, ActivitySection } from "@/lib/activity-overview";
import { formatExactCount } from "@/lib/analytics-aggregates";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, Spark } from "./_parts";

type Model = ReturnType<typeof activityOverviewModel>;

/** Stellar · small. The period's total transactions or operations in compact form with rolling digits, over a line of the daily values. */
export function RecordsTotalWidget({ index, section, model, loading }: { index?: number; section: ActivitySection; model: Model; loading: boolean }) {
  return (
    <Widget size="small" index={index} label={`Total ${section}`}>
      <WidgetHeader icon={<NumberSymbol20Filled />} tint="var(--ios-blue)" title={`Total ${section}`} subtitle="Selected period" />
      <div className="mt-2.5">
        {loading ? <Placeholder className="h-7 w-24" /> : model.total === null ? <span className={HERO}>—</span> : <AnimatedNumber value={Number(model.total)} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      </div>
      <p className={META} title={model.total ? formatExactCount(model.total) : undefined}>
        {loading ? "Loading the period…" : model.total === null ? "Complete period required" : formatExactCount(model.total) + " exact"}
      </p>
      <Spark values={model.points.map((point) => point.value)} tint="var(--ios-blue)" index={index} height={62} live={false} />
    </Widget>
  );
}
