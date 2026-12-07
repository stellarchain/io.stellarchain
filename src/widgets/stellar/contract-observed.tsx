"use client";

import { ChartMultiple20Regular, DataArea20Regular, DataHistogram20Filled } from "@fluentui/react-icons";
import { useId, useMemo } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, ReferenceArea, XAxis, YAxis } from "recharts";
import { useAccountQuery } from "@/components/explorer/account-query";
import { InfoLabel } from "@/components/explorer/discovery-ui";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { contractCallTimeline } from "@/lib/contract-detail";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { OpenLink, Placeholder } from "./_parts";

const clock = (n: number) => new Date(n).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" });

/** Stellar · extra large. The loaded, retained calls to one contract by observed UTC interval, as stacked bars or a line. Switch style in the header; select an interval to filter the call list below. Gaps are unobserved, not zero. */
export function ContractObservedWidget({
  index,
  timeline,
  counts,
  loading,
  unavailable,
  id,
}: {
  index?: number;
  timeline: ReturnType<typeof contractCallTimeline>;
  counts: { total: number; failed: number; unknown: number };
  loading: boolean;
  unavailable: boolean;
  id: string;
}) {
  const { params, change } = useAccountQuery();
  const view = params.get("chart") === "area" ? "area" : "bars";
  const minute = Number(params.get("minute") ?? NaN);
  const data = useMemo(
    () =>
      timeline.map((d) => ({
        ...d,
        plot: d.observed ? d.total : null,
        successful: d.observed ? d.successful : null,
        failed: d.observed ? d.failed : null,
        unknown: d.observed ? d.unknown : null,
      })),
    [timeline],
  );
  const uid = useId().replaceAll(":", "");
  const selected = data.find((d) => d.time === minute);
  const step = data.length > 1 ? data[1].time - data[0].time : 5000;
  return (
    <Widget size="xlarge" index={index}>
      <div role="region" aria-label="Observed contract activity" aria-busy={loading || undefined} className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<DataHistogram20Filled />}
          tint="var(--ios-blue)"
          title={
            <InfoLabel label="activity coverage" info="Only the loaded retained calls are charted. Gaps are unobserved intervals, not proof of zero activity. Select a time interval to inspect its calls.">
              <h2>Observed activity</h2>
            </InfoLabel>
          }
          subtitle={
            (unavailable && !data.length ? "—" : number(counts.total)) +
            " loaded calls" +
            (data.length ? " · " + clock(data[0].time) + "–" + clock(data.at(-1)!.time) + " UTC" : "")
          }
          extra={
            <div className="flex shrink-0 items-center gap-1.5">
              <ToggleGroup type="single" value={view} onValueChange={(v) => v && change({ chart: v === "bars" ? null : v })} size="sm" aria-label="Contract activity chart style">
                <ToggleGroupItem value="bars" aria-label="Activity bars" title="Bars">
                  <ChartMultiple20Regular />
                </ToggleGroupItem>
                <ToggleGroupItem value="area" aria-label="Activity line" title="Line">
                  <DataArea20Regular />
                </ToggleGroupItem>
              </ToggleGroup>
              <OpenLink href={"/contracts/" + id + "/insights"} label="Historical analytics" />
            </div>
          }
        />
        <div className="mt-2 flex min-h-0 flex-1">
        {loading ? (
          <Placeholder role="status" aria-label="Loading contract activity" className="size-full rounded-xl" />
        ) : !data.length ? (
          <p className="m-auto max-w-[32ch] text-center text-[12px] text-tertiary">{unavailable ? "Observed calls are unavailable right now." : "No retained calls match this view."}</p>
        ) : (
          <ChartContainer
            className="aspect-auto size-full"
            config={{
              successful: { label: "Successful", color: "var(--ios-blue)" },
              failed: { label: "Failed", color: "var(--ios-red)" },
              unknown: {
                label: "Unknown outcome",
                color: "var(--ant-color-text-quaternary)",
              },
              plot: { label: "Observed calls", color: "var(--ios-blue)" },
            }}
            role="img"
            aria-label="Loaded contract calls by observed UTC interval. Select an interval to filter the call list."
          >
            <ComposedChart
              data={data}
              margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
              accessibilityLayer
              onClick={(state) => {
                const d =
                  state.activeTooltipIndex != null
                    ? data[Number(state.activeTooltipIndex)]
                    : data.find(
                        (d) => String(d.time) === String(state.activeLabel),
                      );
                if (d) change({ minute: String(d.time) });
              }}
            >
              <defs>
                <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--ios-blue)"
                    stopOpacity={0.32}
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--ios-blue)"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 4" />
              <XAxis
                dataKey="time"
                tickFormatter={clock}
                tickLine={false}
                axisLine={false}
                minTickGap={40}
              />
              <YAxis
                width={32}
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(label) =>
                      new Date(Number(label)).toLocaleString("en-GB", {
                        timeZone: "UTC",
                      }) + " UTC"
                    }
                  />
                }
              />
              {selected && (
                <ReferenceArea
                  x1={minute}
                  x2={data.find((d) => d.time >= minute + step)?.time ?? minute}
                  fill="var(--ios-blue)"
                  fillOpacity={0.12}
                />
              )}
              {view === "area" ? (
                <Area
                  dataKey="plot"
                  type="monotone"
                  stroke="var(--ios-blue)"
                  strokeWidth={2}
                  fill={"url(#" + uid + ")"}
                  dot={data.length === 1}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ) : (
                <>
                  <Bar
                    dataKey="successful"
                    stackId="calls"
                    fill="var(--ios-blue)"
                    radius={
                      counts.failed === 0 && counts.unknown === 0
                        ? [3, 3, 0, 0]
                        : 0
                    }
                    maxBarSize={28}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="failed"
                    stackId="calls"
                    fill="var(--ios-red)"
                    maxBarSize={28}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="unknown"
                    stackId="calls"
                    fill="var(--ant-color-text-quaternary)"
                    maxBarSize={28}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ChartContainer>
        )}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-tertiary">
          <span>Retained calls · incomplete history</span>
          {data.length > 0 && (
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-ios-blue" />
                {view === "area" ? "All observed calls" : "Successful"}
              </span>
              {view !== "area" && (
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-ios-red" />
                  Failed
                </span>
              )}
              {view !== "area" && counts.unknown > 0 && <span>Unknown outcome</span>}
            </span>
          )}
        </div>
      </div>
    </Widget>
  );
}
