"use client";

import { useId } from "react";
import { Area, Bar, CartesianGrid, Cell, ComposedChart, XAxis, YAxis } from "recharts";
import { PartialPeriodMarkers, PartialPeriodPattern } from "@/components/explorer/chart-period-annotations";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { PartialPeriodAnnotation } from "@/lib/chart-periods";
import type { OverviewPaymentPoint } from "@/lib/overview-model";
import { number } from "@/lib/stellar-model";

const compactAxis = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

export function PaymentActivityChart({
  points,
  partialPeriods,
  view,
  dateLabel,
  onDaySelect,
}: {
  points: OverviewPaymentPoint[];
  partialPeriods: PartialPeriodAnnotation[];
  view: "area" | "bars";
  dateLabel: (day: string) => string;
  onDaySelect: (day: string) => void;
}) {
  const gradient = useId().replaceAll(":", "");
  const ticks = points
    .filter(
      (_, index) =>
        index === 0 ||
        index === points.length - 1 ||
        index % Math.max(1, Math.ceil((points.length - 1) / 5)) === 0,
    )
    .map((point) => point.key);
  const primaryLabel = view === "area" ? "All payments" : "Direct payments";
  const secondaryLabel = "Path payments";

  return (
    <ChartContainer
      config={{
        total: { label: "All payments", color: "var(--ios-blue)" },
        successful: { label: "Direct payments", color: "var(--ios-blue)" },
        failed: { label: "Path payments", color: "var(--ios-teal)" },
      }}
      className="aspect-auto size-full"
      role="group"
      aria-label="Payment operations per UTC day. Select a completed day to open analytics. Unavailable days are gaps; the latest day is provisional."
    >
      <ComposedChart
        data={points}
        accessibilityLayer
        margin={{ left: 0, right: 4, top: 8, bottom: 0 }}
        barCategoryGap="25%"
        onClick={(state) => {
          const point =
            state.activeTooltipIndex != null
              ? points[Number(state.activeTooltipIndex)]
              : points.find((p) => p.key === state.activeLabel);
          if (point) onDaySelect(point.key);
        }}
      >
        <defs>
          <PartialPeriodPattern id={gradient + "partial-successful"} />
          <PartialPeriodPattern
            id={gradient + "partial-failed"}
            color="var(--color-failed)"
          />
          {["total", "failed"].map((key) => (
            <linearGradient key={key} id={gradient + key} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={`var(--color-${key})`} stopOpacity={0.3} />
              <stop offset="100%" stopColor={`var(--color-${key})`} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="key"
          ticks={ticks}
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          minTickGap={50}
          interval="preserveStartEnd"
          tickFormatter={(key) => dateLabel(String(key))}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          width={40}
          tickCount={4}
          allowDecimals={false}
          tickFormatter={compactAxis}
        />
        <ChartTooltip
          cursor={
            view === "area"
              ? { stroke: "var(--ant-color-text-quaternary)", strokeDasharray: "3 3" }
              : { fill: "var(--ant-color-fill-tertiary)" }
          }
          content={
            <ChartTooltipContent
              labelFormatter={(key, payload) =>
                `${dateLabel(String(key))} · UTC${payload?.[0]?.payload?.state === "partial" ? " · day in progress" : ""}`
              }
              formatter={(value, _name, item) => {
                const partial = partialPeriods.find(
                  (p) => p.x === item.payload?.key,
                );
                return (
                  <span className="flex w-full items-center justify-between gap-4">
                    <span className="text-muted-foreground">
                      {item.dataKey === "failed" ? secondaryLabel : primaryLabel}
                    </span>
                    <strong className="font-mono tabular-nums">
                      {number(Number(value))}
                    </strong>
                    {item.dataKey === "total" && partial && (
                      <span className="sr-only">{partial.description}</span>
                    )}
                  </span>
                );
              }}
            />
          }
        />
        {view === "area"
          ? ["total", "failed"].map((key) => (
              <Area
                key={key}
                dataKey={key}
                type="monotone"
                stroke={`var(--color-${key})`}
                fill={key === "total" ? `url(#${gradient + key})` : "transparent"}
                strokeWidth={key === "total" ? 2 : 1.25}
                strokeDasharray={key === "failed" ? "4 4" : undefined}
                dot={false}
                activeDot={{ r: 3, stroke: "var(--widget-surface)", strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))
          : ["successful", "failed"].map((key) => (
              <Bar
                key={key}
                dataKey={key}
                stackId="activity"
                fill={`var(--color-${key})`}
                radius={key === "failed" ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                maxBarSize={22}
                isAnimationActive={false}
                onClick={(entry, _index, event) => {
                  event.stopPropagation();
                  if (typeof entry.payload?.key === "string")
                    onDaySelect(entry.payload.key);
                }}
              >
                {points.map((point) => (
                  <Cell
                    key={point.key}
                    fill={
                      partialPeriods.some((p) => p.x === point.key)
                        ? `url(#${gradient + "partial-" + key})`
                        : `var(--color-${key})`
                    }
                  />
                ))}
              </Bar>
            ))}
        <PartialPeriodMarkers periods={partialPeriods} />
      </ComposedChart>
    </ChartContainer>
  );
}
