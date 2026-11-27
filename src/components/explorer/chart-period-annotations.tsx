"use client";
import { Fragment } from "react";
import { ReferenceDot, ReferenceLine } from "recharts";
import type { PartialPeriodAnnotation } from "@/lib/chart-periods";

export { PartialPeriodBadge, PartialPeriodNotice } from "./chart-period-notice";

export function PartialPeriodPattern({
  id,
  color = "var(--primary)",
}: {
  id: string;
  color?: string;
}) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6">
      <rect width="6" height="6" fill={color} fillOpacity={0.12} />
      <path d="M-2 2L2 -2M0 6L6 0M4 8L8 4" stroke={color} strokeWidth={1.5} />
    </pattern>
  );
}
export function PartialPeriodMarkers({
  periods,
}: {
  periods: PartialPeriodAnnotation[];
}) {
  return (
    <>
      {periods.map((period) => (
        <Fragment key={period.x}>
          {period.inProgress && (
            <ReferenceLine
              x={period.x}
              stroke="var(--primary)"
              strokeOpacity={0.06}
              strokeWidth={16}
              className="partial-period-shade"
            />
          )}
          <ReferenceLine
            x={period.x}
            stroke="var(--primary)"
            strokeOpacity={0.4}
            strokeDasharray="3 4"
            className="partial-period-guide"
          />
          {period.value !== null && (
            <ReferenceDot
              x={period.x}
              y={period.value}
              r={5}
              fill="var(--card)"
              stroke="var(--primary)"
              strokeWidth={2}
              strokeDasharray={period.inProgress ? "2 2" : undefined}
              ifOverflow="visible"
              className="partial-period-marker"
            />
          )}
        </Fragment>
      ))}
    </>
  );
}
