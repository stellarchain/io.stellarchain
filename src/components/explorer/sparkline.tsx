"use client";

import { Line, LineChart, YAxis } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { cn } from "@/lib/utils";

export function Sparkline({
  values,
  label,
  color = "var(--chart-2)",
  className,
}: {
  values: { value: number | null }[];
  label: string;
  color?: string;
  className?: string;
}) {
  if (values.filter(point => point.value !== null).length < 2)
    return <span className="text-muted-foreground">—</span>;
  return (
    <ChartContainer
      role="group"
      config={{ value: { label, color } }}
      className={cn("h-9 w-24", className)}
      aria-label={label}
    >
      <LineChart data={values}>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Line
          dataKey="value"
          stroke="var(--color-value)"
          strokeWidth={1.5}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}
