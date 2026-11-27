"use client";

import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, Spark } from "./_parts";
import { MetricNumber } from "./_analytics-parts";

/** Stellar · small. The selected period's own figure (its total, its daily mean or its last observation) with rolling digits over the daily line. */
export function AnalyticsTotalWidget({
  index,
  icon,
  tint,
  label,
  value,
  unit,
  note,
  values,
  loading,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  /** How the period is summarised: "Period total", "Mean daily value"… */
  label: string;
  value: number | null;
  unit: string;
  note: string;
  /** Daily values across the period, oldest first; gaps stay gaps. */
  values: (number | null)[];
  loading: boolean;
}) {
  return (
    <Widget size="small" index={index} label={label}>
      <WidgetHeader icon={icon} tint={tint} title={label} subtitle={unit} />
      <div className="mt-2.5">{loading ? <Placeholder className="h-7 w-24" /> : <MetricNumber value={value} unit={unit} className={HERO} />}</div>
      <p className={META}>{loading ? "Loading the period…" : value === null ? "No complete observation" : note}</p>
      <Spark values={loading ? [] : values} tint={tint} index={index} height={62} live={false} />
    </Widget>
  );
}
