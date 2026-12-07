"use client";
import { formatUtcDay } from "@/lib/date-format";
import { useCallback, useId, useMemo, type ReactNode } from "react";
import Link from "next/link";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceDot,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useHistoryScope } from "@/hooks/use-history-scope";
import { controlledHistoryRead } from "@/lib/history-control";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { useStellar } from "./stellar-provider";
import { useAccountQuery } from "./account-query";
import { QueryError, InfoLabel } from "./discovery-ui";
import { compact } from "@/lib/stellar-model";
import {
  Apps20Filled,
  ArrowRight16Regular,
  CheckmarkCircle20Filled,
  DataArea20Filled,
  DataBarVertical16Regular,
  DataLine16Regular,
  DeveloperBoard20Filled,
  Dismiss16Regular,
  Flash20Filled,
} from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ContractNetworkMetricWidget } from "@/widgets/stellar/contract-network-metric";
import { loadAnalyticsHistory, type Observation } from "@/lib/analytics-model";
import {
  CONTRACT_METRICS,
  contractHistoryRange,
  contractNetworkModel,
  type ContractDay,
  type ContractMetric,
} from "@/lib/contract-directory";

const METRIC_LOOK: Record<ContractMetric, { icon: ReactNode; tint: string; ring: string; short: string }> = {
  invocations: { icon: <Flash20Filled />, tint: "var(--ios-orange)", ring: "ring-2 ring-ios-orange", short: "Calls" },
  active: { icon: <Apps20Filled />, tint: "var(--ios-purple)", ring: "ring-2 ring-ios-purple", short: "Active / day" },
  success: { icon: <CheckmarkCircle20Filled />, tint: "var(--ios-green)", ring: "ring-2 ring-ios-green", short: "Success" },
  instructions: { icon: <DeveloperBoard20Filled />, tint: "var(--ios-teal)", ring: "ring-2 ring-ios-teal", short: "CPU" },
};
const periods = ([
  ["7", "7 days"],
  ["30", "30 days"],
  ["90", "90 days"],
  ["365", "1 year"],
  ["all", "All history"],
] as const).filter(([value]) => IS_MAINNET || value !== "all");
const dateLabel = (date: string, year = false) =>
  formatUtcDay(date + "T00:00:00Z", year);
export function ContractNetworkChart() {
  const { params, change } = useAccountQuery(),
    { now } = useStellar();
  const period = periods.some(([value]) => value === params.get("period"))
    ? params.get("period")!
    : "30";
  const metric: ContractMetric = CONTRACT_METRICS.some(
    (m) => m.id === params.get("metric"),
  )
    ? (params.get("metric") as ContractMetric)
    : "invocations";
  const view = params.get("chart") === "bars" ? "bars" : "area";
  const selected = params.get("day") ?? "";
  const utcDay = Math.floor(now / 86400000);
  const range = useMemo(
    () => contractHistoryRange(utcDay * 86400000, period),
    [utcDay, period],
  );
  const from = range?.previousFrom ?? range?.from,
    to = range?.to;
  const historyKey = from && to ? "contracts-network:" + from + ":" + to : null;
  const readHistory = useHistoryScope(historyKey);
  const loader = useCallback(
    (fresh: boolean) => readHistory(control =>
      loadAnalyticsHistory("contracts", to!, from!, controlledHistoryRead(control, path =>
        cachedRead<{ _embedded: { records: (Observation & ContractDay)[] } }>(
          path +
            "&fields=active,invocations,failed_calls,instructions,resource_fees",
          fresh,
        ),
      )),
    ),
    [from, to, readHistory],
  );
  const read = useExplorerQuery(historyKey, loader, { refreshInterval: period === "all" ? 0 : 60000 });
  const model = useMemo(
    () =>
      range && read.data
        ? contractNetworkModel(read.data._embedded.records, range)
        : null,
    [range, read.data],
  );
  const definition = CONTRACT_METRICS.find((m) => m.id === metric)!;
  const gradient = useId().replaceAll(":", "") + "-contracts";
  const panelId = gradient + "-panel";
  const activeDay = model?.days.find((day) => day.date === selected);
  const tint = METRIC_LOOK[metric].tint;
  const pending = !read.data && !read.error;
  return (
    <section
      className="shelf-grid"
      role="region"
      aria-label="Contract network analytics"
      aria-busy={read.loading || read.refreshing || undefined}
    >
      <div className="bento">
        <Widget size="xlarge" index={0} label="Network activity">
          <WidgetHeader
            icon={<DataArea20Filled />}
            tint={tint}
            title={
              <span className="flex items-center gap-1.5">
                <h2 className="truncate">{definition.title}</h2>
                {read.refreshing && <Spinner aria-label="Loading contract history" />}
                <InfoLabel
                  label="network and directory scope"
                  info="These daily network statistics cover completed UTC days. The contract directory below has a separate rolling 24-hour retained-activity window."
                >
                  <span className="sr-only">Network and directory scope</span>
                </InfoLabel>
              </span>
            }
            subtitle={
              (range
                ? dateLabel(range.from, true) + " – " + dateLabel(range.to, true) + " · completed UTC days"
                : "Loading network history") +
              (model && model.covered < model.expected ? " · " + model.covered + "/" + model.expected + " days covered" : "") +
              (!IS_MAINNET && params.get("period") === "all" ? " · Full history is unavailable on this network" : "") +
              (read.stale ? " · showing the last successful update" : "")
            }
            extra={
              <span className="flex items-center gap-2">
                <ToggleGroup
                  type="single"
                  size="sm"
                  value={view}
                  onValueChange={(value) =>
                    value && change({ chart: value === "area" ? null : value })
                  }
                  aria-label="Network chart style"
                  className="@max-[419px]:hidden"
                >
                  <ToggleGroupItem value="area" aria-label="Area chart">
                    <DataLine16Regular />
                  </ToggleGroupItem>
                  <ToggleGroupItem value="bars" aria-label="Bar chart">
                    <DataBarVertical16Regular />
                  </ToggleGroupItem>
                </ToggleGroup>
                <Select
                  value={period}
                  onValueChange={(value) =>
                    change({ period: value === "30" ? null : value, day: null })
                  }
                >
                  <SelectTrigger size="sm" className="w-28" aria-label="Network history period">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {periods.map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </span>
            }
          />
          <div
            id={panelId}
            role="group"
            aria-label={definition.title}
            className="mt-2 flex min-h-0 flex-1 flex-col"
          >
        <QueryError error={read.error} retry={read.retry} />
        {pending ? (
          <Skeleton className="min-h-0 w-full flex-1" />
        ) : !model?.days.some((day) => day[metric] !== null) ? (
          <RecordEmpty
            title="History unavailable"
            description="No complete observations are available for this metric and period."
            icon={<DataBarVertical16Regular />}
            className="min-h-0 flex-1 py-6"
          />
        ) : (
          <ChartContainer
            className="aspect-auto min-h-0 w-full flex-1"
            config={{
              [metric]: { label: definition.title, color: tint },
            }}
            role="img"
            aria-label={
              definition.title +
              " by completed UTC day. Missing dates are gaps. Select a day to inspect its value."
            }
          >
            <ComposedChart
              data={model?.days ?? []}
              margin={{ left: 2, right: 8, top: 8, bottom: 0 }}
              accessibilityLayer
              onClick={(state) => {
                const day =
                  state.activeTooltipIndex != null
                    ? model?.days[Number(state.activeTooltipIndex)]?.date
                    : typeof state.activeLabel === "string"
                      ? state.activeLabel
                      : null;
                if (day) change({ day });
              }}
            >
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={tint}
                    stopOpacity={0.24}
                  />
                  <stop
                    offset="100%"
                    stopColor={tint}
                    stopOpacity={0.01}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 4" />
              <XAxis
                dataKey="date"
                tickFormatter={(date) => dateLabel(date, period === "all")}
                tickLine={false}
                axisLine={false}
                minTickGap={40}
                tickMargin={10}
              />
              <YAxis
                width={48}
                tickFormatter={(v) =>
                  metric === "success" ? v + "%" : compact(Number(v))
                }
                tickLine={false}
                axisLine={false}
                domain={metric === "success" ? [0, 100] : [0, "auto"]}
              />
              <ChartTooltip
                cursor={{ stroke: "var(--border)" }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(label) => String(label) + " · UTC"}
                    formatter={(value) => (
                      <span className="font-mono">
                        {Number(value).toLocaleString("en-US", {
                          maximumFractionDigits: metric === "success" ? 4 : 0,
                        })}
                        {metric === "success" ? "%" : " " + definition.unit}
                      </span>
                    )}
                  />
                }
              />
              {view === "bars" ? (
                <Bar
                  dataKey={metric}
                  fill={tint}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              ) : (
                <Area
                  dataKey={metric}
                  type="monotone"
                  stroke={tint}
                  fill={"url(#" + gradient + ")"}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
              {activeDay && activeDay[metric] !== null && (
                <ReferenceDot
                  x={selected}
                  y={activeDay[metric]!}
                  r={4}
                  fill={tint}
                  stroke="var(--widget-surface)"
                />
              )}
            </ComposedChart>
          </ChartContainer>
        )}
          </div>
          <div className="mt-1.5 flex min-h-6 flex-wrap items-center justify-end gap-2 text-[11px] text-tertiary">
        {activeDay ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">
              {dateLabel(selected, true)} ·{" "}
              {activeDay[metric] === null
                ? "Unavailable"
                : activeDay[metric]!.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  }) +
                  " " +
                  definition.unit}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Clear selected day"
              onClick={() => change({ day: null })}
            >
              <Dismiss16Regular />
            </Button>
            <Button variant="subtle-link" size="xs" asChild>
              <Link
                href={
                  "/analytics?section=applications&metric=contracts%2Ffunctions&day=" +
                  selected
                }
              >
                Inspect functions
                <ArrowRight16Regular data-icon="inline-end" />
              </Link>
            </Button>
          </div>
        ) : (
          <span>Select a day to inspect</span>
        )}
          </div>
        </Widget>
        {/* One cell per measure; pressing one puts it on the chart. */}
        <div role="group" aria-label="Network activity metric" className="contents">
          {CONTRACT_METRICS.map((item, i) => {
            const summary = model?.summary[item.id];
            return (
              <ContractNetworkMetricWidget
                key={item.id}
                index={i + 1}
                icon={METRIC_LOOK[item.id].icon}
                tint={METRIC_LOOK[item.id].tint}
                title={METRIC_LOOK[item.id].short}
                name={item.title}
                definition={item.definition}
                value={summary?.value ?? null}
                exact={summary?.exact}
                percent={item.id === "success"}
                change={summary?.change ?? null}
                changeUnit={item.id === "success" ? " pp" : "%"}
                note={period === "all" ? "Available history" : "Previous period unavailable"}
                series={model?.days.map((day) => day[item.id]) ?? []}
                loading={pending}
                selected={metric === item.id}
                selectedClassName={METRIC_LOOK[item.id].ring}
                onSelect={() => change({ metric: item.id === "invocations" ? null : item.id })}
                controls={panelId}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
