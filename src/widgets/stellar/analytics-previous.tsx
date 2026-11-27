"use client";

import { History20Filled } from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { BarRows, MetricNumber, metricText } from "./_analytics-parts";

/** Stellar · small. The equal period before the selected one, with the two periods as bars that grow against each other. */
export function AnalyticsPreviousWidget({
  index,
  current,
  previous,
  unit,
  dates,
  reason,
  loading,
}: {
  index?: number;
  current: number | null;
  previous: number | null;
  unit: string;
  /** The earlier period's dates, or why there is none. */
  dates: string;
  /** Set when comparison is off or impossible; the figure is then a dash. */
  reason?: string;
  loading: boolean;
}) {
  const top = Math.max(current ?? 0, previous ?? 0) || 1;
  const rows = [
    { label: "This", value: current, tint: "var(--ios-blue)" },
    { label: "Before", value: reason ? null : previous, tint: "var(--ios-teal)" },
  ];
  return (
    <Widget size="small" index={index} label="Previous period">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-teal)" title="Previous period" subtitle={unit} />
      <div className="mt-2.5">{loading ? <Placeholder className="h-7 w-24" /> : <MetricNumber value={reason ? null : previous} unit={unit} className={HERO} />}</div>
      <p className={META} title={reason ?? dates}>
        {reason ?? dates}
      </p>
      <BarRows
        className="mt-auto"
        index={index}
        rows={rows.map((row) => ({ label: row.label, tint: row.tint, value: loading ? "…" : metricText(row.value, unit), fraction: loading || row.value === null ? null : row.value / top }))}
      />
    </Widget>
  );
}
