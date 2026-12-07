"use client";

import { NumberSymbol20Filled } from "@fluentui/react-icons";
import type { activityOverviewModel, ActivitySection } from "@/lib/activity-overview";
import { formatExactCount } from "@/lib/analytics-aggregates";
import { Spark } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

type Model = ReturnType<typeof activityOverviewModel>;

/** Stellar · small. The period's total transactions or operations in compact form with rolling digits, over a line of the daily values. */
export function RecordsTotalWidget({ index, section, model, loading }: { index?: number; section: ActivitySection; model: Model; loading: boolean }) {
  return (
    <FigureTile
      index={index}
      label={`Total ${section}`}
      icon={<NumberSymbol20Filled />}
      tint="var(--ios-blue)"
      title={`Total ${section}`}
      subtitle="Selected period"
      figure={reading(model.total === null ? null : Number(model.total), loading, "Complete period required")}
      format={{ notation: "compact", maximumFractionDigits: 2 }}
      note={loading || model.total === null ? "Loading the period…" : <span title={formatExactCount(model.total)}>{formatExactCount(model.total)} exact</span>}
    >
      <Spark values={model.points.map((point) => point.value)} tint="var(--ios-blue)" index={index} height={62} live={false} />
    </FigureTile>
  );
}
