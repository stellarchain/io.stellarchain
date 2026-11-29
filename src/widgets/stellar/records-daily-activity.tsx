"use client";

import { formatUtcDay } from "@/lib/date-format";
import { DataBarVertical20Filled } from "@fluentui/react-icons";
import { ChartNoAxesColumn } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useId } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { activityOverviewModel, ActivitySection, ActivityTypesData } from "@/lib/activity-overview";
import { formatExactCount } from "@/lib/analytics-aggregates";
import type { AnalyticsRange } from "@/lib/analytics-model";
import { compact } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";
import { Dot } from "./_records-parts";

type Model = ReturnType<typeof activityOverviewModel>;
type Update = (values: Record<string, string | null>) => void;

/** Stellar · extra large. Daily transactions or operations across the selected period as stacked bars or a line; switch the style in the header and hover a day for its exact counts. */
export function RecordsDailyActivityWidget({
  index,
  section,
  range,
  model,
  loading,
  unavailable,
  data,
  update,
}: {
  index?: number;
  section: ActivitySection;
  range: AnalyticsRange;
  model: Model;
  loading: boolean;
  unavailable: boolean;
  data?: ActivityTypesData;
  update: Update;
}) {
  const params = useSearchParams();
  const view = params.get("chart") === "line" ? "line" : "bars";
  const gradient = useId().replaceAll(":", "");
  const stacked = section === "transactions" && view === "bars";
  const hasData = model.points.some((point) => point.value !== null);
  const long = range.days > 180;
  const noun = section === "transactions" ? "Transactions" : "Operations";
  return (
    <Widget size="xlarge" index={index}>
      <WidgetHeader
        icon={<DataBarVertical20Filled />}
        tint="var(--ios-blue)"
        title={<h2>Daily {section}</h2>}
        subtitle="Completed UTC days · includes failed attempts"
        extra={
          <ToggleGroup type="single" size="sm" value={view} onValueChange={(value) => value && update({ chart: value === "bars" ? null : value })} aria-label="Daily chart style" className="shrink-0">
            <ToggleGroupItem value="bars">Bars</ToggleGroupItem>
            <ToggleGroupItem value="line">Line</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div className="flex items-baseline gap-2">
          {loading ? (
            <Placeholder className="h-[34px] w-28" />
          ) : model.total === null ? (
            <span className="text-[34px] leading-none font-semibold tracking-tight text-heading">—</span>
          ) : (
            <span title={formatExactCount(model.total)}>
              <AnimatedNumber value={Number(model.total)} format={{ notation: "compact", maximumFractionDigits: 2 }} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
            </span>
          )}
          <span className="text-[12px] text-secondary">{model.total === null && !loading ? "period total unavailable" : section}</span>
        </div>
        {stacked && (
          <div className="flex gap-3 text-[11px] text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Dot tint="var(--ios-blue)" />
              Successful
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Dot tint="var(--ios-red)" />
              Failed
            </span>
          </div>
        )}
      </div>
      <div className="mt-2 min-h-0 flex-1">
        {loading ? (
          <div className="skeleton size-full rounded-xl" />
        ) : !hasData ? (
          <RecordEmpty
            title={unavailable ? "Analytics unavailable" : "No complete observations"}
            description={unavailable ? "Try again to load this overview." : "Choose another period; missing history stays unavailable."}
            icon={<ChartNoAxesColumn />}
            className="min-h-0 py-6"
          />
        ) : (
          <ChartContainer
            config={{ value: { label: noun, color: "var(--ios-blue)" }, successful: { label: "Successful", color: "var(--ios-blue)" }, failed: { label: "Failed", color: "var(--ios-red)" } }}
            className="aspect-auto size-full"
            role="group"
            aria-label={`Daily ${section} for ${range.days} completed UTC days. Missing dates are gaps.`}
          >
            <ComposedChart data={model.points} accessibilityLayer margin={{ top: 8, left: 0, right: 4, bottom: 0 }}>
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickFormatter={(d) => (long ? new Date(d).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }) : formatUtcDay(d))}
                tickLine={false}
                axisLine={false}
                minTickGap={36}
                tickMargin={8}
              />
              <YAxis tickFormatter={(value) => compact(Number(value))} tickLine={false} axisLine={false} width={40} domain={[0, "auto"]} tickCount={4} />
              <ChartTooltip
                cursor={view === "line" ? { stroke: "var(--ant-color-text-quaternary)", strokeDasharray: "3 3" } : { fill: "var(--ant-color-fill-tertiary)" }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(label) => formatUtcDay(String(label), long) + " · UTC"}
                    formatter={(_, key, item) => (
                      <div className="flex w-full justify-between gap-4">
                        <span>{key === "successful" ? "Successful" : key === "failed" ? "Failed" : noun}</span>
                        <strong className="font-mono tabular-nums">{formatExactCount(key === "successful" ? item.payload.successfulExact : key === "failed" ? item.payload.failedExact : item.payload.exact)}</strong>
                      </div>
                    )}
                  />
                }
              />
              {view === "line" ? (
                <Area dataKey="value" type="monotone" stroke="var(--color-value)" fill={`url(#${gradient})`} strokeWidth={2} connectNulls={false} dot={false} isAnimationActive={false} />
              ) : stacked ? (
                <>
                  <Bar dataKey="successful" stackId="outcomes" fill="var(--color-successful)" maxBarSize={28} isAnimationActive={false} />
                  <Bar dataKey="failed" stackId="outcomes" fill="var(--color-failed)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                </>
              ) : (
                <Bar dataKey="value" fill="var(--color-value)" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
              )}
            </ComposedChart>
          </ChartContainer>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 text-[11px] leading-[18px] text-tertiary tabular">
        <span>
          {formatUtcDay(range.from, long)} – {formatUtcDay(range.to, long)} · {model.covered}/{range.days} days covered
        </span>
        {data && <span title={data.watermark.closed_at}>Snapshot #{formatExactCount(data.watermark.through_ledger)}</span>}
      </div>
    </Widget>
  );
}
