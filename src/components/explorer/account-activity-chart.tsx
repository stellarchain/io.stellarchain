"use client";
import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  Area,
  Bar,
  ComposedChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import { CalendarDays, ChartSpline, ChartColumn, Info, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type {
  AccountActivityChartModel,
  AccountActivityDay,
  ActivityAggregateResponse,
} from "@/lib/account-activity";
import { compact, number, utcDateTime } from "@/lib/stellar-model";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
import {
  calendarPeriodCoverage,
  type PartialPeriodAnnotation,
} from "@/lib/chart-periods";
import {
  PartialPeriodMarkers,
  PartialPeriodNotice,
  PartialPeriodPattern,
} from "./chart-period-annotations";
import { Pulse20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";

type Model = AccountActivityChartModel;
export type ActivityChartView = "calendar" | "line" | "bars";
/** A calendar column's narrowest step, as a share of its row's: days at most ~1.2× taller than wide. */
const NARROWEST_DAY = 0.85;
const utc = (key: string) => new Date(key + "T00:00:00Z");
export const AccountActivityChart = memo(function AccountActivityChart({
  model,
  span,
  view,
  onView,
  selectedDay,
  onDay,
  loading,
  complete,
  error: requestError,
  onRetry,
  snapshot,
  index,
}: {
  /** Position in the board, for the widget's entrance. */
  index?: number;
  model?: Model;
  span: number;
  view: ActivityChartView;
  onView: (view: ActivityChartView) => void;
  selectedDay: string;
  onDay: (day: string) => void;
  loading: boolean;
  complete: boolean;
  error?: string;
  onRetry?: () => void;
  snapshot?: ActivityAggregateResponse["snapshot"];
}) {
  const error = isRateLimitMessage(requestError) ? undefined : requestError;
  const coverageId = useId();
  const gradientId = coverageId.replaceAll(":", "") + "-activity";
  const anchor = model?.days.at(-1)?.key ?? "";
  const partialPeriods: PartialPeriodAnnotation[] =
    model?.days.flatMap((day) => {
      if (!["partial", "open"].includes(day.state) || day.count === null)
        return [];
      const coverage = calendarPeriodCoverage(
        day.key,
        day.key,
        "1d",
        anchor,
        true,
      );
      return coverage ? [{ ...coverage, x: day.key, value: day.count }] : [];
    }) ?? [];
  const partialTail = partialPeriods.at(-1);
  const length = model?.days.length ?? span;
  const ticks = model?.days
    .filter((day, index, days) => {
      if (index === 0 || index === days.length - 1) return true;
      const date = utc(day.key);
      return length > 730
        ? date.getUTCMonth() === 0 && date.getUTCDate() === 1
        : length > 90
          ? date.getUTCDate() === 1 && date.getUTCMonth() % 2 === 0
          : length > 30
            ? date.getUTCDate() === 1
            : index % 7 === 0;
    })
    .map((day) => day.key);
  return (
    <Widget size="xlarge" index={index}>
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      role="region"
      aria-label="Account activity charts"
    >
      <WidgetHeader
        icon={<Pulse20Filled />}
        tint="var(--ios-blue)"
        title="Activity"
        subtitle="Operations per UTC day"
        extra={
          <div className="flex shrink-0 items-center gap-1.5">
            {model && loading && (
              <Spinner aria-label="Loading activity for selected period" />
            )}
            <ToggleGroup
              type="single"
              size="sm"
              value={view}
              onValueChange={(v) => v && onView(v as ActivityChartView)}
              aria-label="Activity visualization"
            >
              <ToggleGroupItem
                value="calendar"
                aria-label="Calendar"
                title="Calendar heatmap"
              >
                <CalendarDays />
              </ToggleGroupItem>
              <ToggleGroupItem value="line" aria-label="Line" title="Line chart">
                <ChartSpline />
              </ToggleGroupItem>
              <ToggleGroupItem value="bars" aria-label="Bars" title="Bar chart">
                <ChartColumn />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        }
      />
      <dl className="mt-2.5 flex items-baseline gap-2">
        <dt className="order-2 text-[12px] text-secondary">operations</dt>
        <dd
          className="text-[34px] leading-none font-semibold tracking-tight text-heading"
          title={
            model?.operations == null
              ? undefined
              : number(model.operations) + " operations"
          }
          aria-label={
            model?.operations == null
              ? "Unavailable"
              : number(model.operations)
          }
        >
          {model?.operations == null ? (
            "—"
          ) : (
            <AnimatedNumber
              value={model.operations}
              format={model.operations >= 1000000 ? { notation: "compact", maximumFractionDigits: 2 } : undefined}
            />
          )}
        </dd>
      </dl>
      <div
        className="mt-2 flex min-h-0 flex-1 flex-col gap-2"
        aria-describedby={coverageId}
      >
        <p id={coverageId} className="sr-only">
          Daily operations in UTC.{" "}
          {complete
            ? "The selected period has aggregate coverage."
            : "Aggregate coverage is incomplete."}{" "}
          Hatched days and gaps have unavailable aggregate coverage. Today is
          open through the snapshot.
          {snapshot &&
            " Through ledger " +
              snapshot.ledger +
              ", computed " +
              utcDateTime(snapshot.computed_at) +
              "."}
        </p>
        <div
          className="relative min-h-0 flex-1"
          data-slot="activity-plot"
        >
          {!model ? (
            error ? (
              <ActivityError
                title="Activity unavailable"
                error={error}
                loading={loading}
                onRetry={onRetry}
                className="max-h-full overflow-y-auto"
              />
            ) : (
              <>
                <Skeleton className="size-full" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Spinner aria-label="Loading account activity" />
                </div>
              </>
            )
          ) : view === "calendar" ? (
            <section
              className="absolute inset-0 min-w-0"
              aria-label="Activity calendar"
            >
              {model.days.length > 366 ? (
                <MonthlyActivityCalendar days={model.days} />
              ) : (
                <ActivityCalendar
                  days={model.days}
                  selected={selectedDay}
                  onDay={onDay}
                />
              )}
            </section>
          ) : (
            <section
              className="absolute inset-0 min-w-0"
              aria-label="Daily operation activity"
            >
              <ChartContainer
                className="h-full w-full aspect-auto"
                role="group"
                aria-label="Operations per UTC day. Missing days are gaps, not zeroes."
                config={{
                  count: { label: "Operations", color: "var(--primary)" },
                }}
              >
                <ComposedChart
                  data={model.days}
                  accessibilityLayer
                  barCategoryGap="12%"
                  barGap={0}
                  margin={{ left: -4, right: 20, top: 8, bottom: 0 }}
                  onClick={(state) => {
                    if (state.activeTooltipIndex == null) return;
                    const row = model.days[Number(state.activeTooltipIndex)];
                    if (row?.count) onDay(row.key);
                  }}
                >
                  <defs>
                    <PartialPeriodPattern id={gradientId + "-partial"} />
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="var(--color-count)"
                        stopOpacity={0.24}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--color-count)"
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                    <linearGradient
                      id={gradientId + "-bars"}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--color-count)"
                        stopOpacity={0.95}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--color-count)"
                        stopOpacity={0.6}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="3 3"
                    stroke="var(--border)"
                  />
                  <XAxis
                    dataKey="key"
                    ticks={ticks}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={28}
                    tickMargin={8}
                    interval="preserveStartEnd"
                    fontSize={11}
                    tickFormatter={(key) => {
                      const edge =
                        key === model.days[0].key ||
                        key === model.days.at(-1)?.key;
                      return utc(String(key)).toLocaleDateString("en-GB", {
                        timeZone: "UTC",
                        month: "short",
                        ...(length > 730
                          ? { year: "numeric" }
                          : length > 90
                            ? edge
                              ? { year: "2-digit" }
                              : {}
                            : { day: "numeric" }),
                      });
                    }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    width={42}
                    tickCount={3}
                    tickMargin={8}
                    fontSize={11}
                    tickFormatter={(value) => compact(Number(value))}
                  />
                  <ChartTooltip
                    cursor={
                      view === "line"
                        ? { stroke: "var(--border)", strokeDasharray: "3 3" }
                        : { fill: "var(--muted)", fillOpacity: 0.6 }
                    }
                    content={
                      <ChartTooltipContent
                        labelFormatter={(key) =>
                          utc(String(key)).toLocaleDateString("en-GB", {
                            timeZone: "UTC",
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          }) + " · UTC"
                        }
                        formatter={(value, _name, item) => (
                          <span className="flex items-center gap-2">
                            <strong className="font-mono tabular-nums">
                              {number(Number(value))}
                            </strong>
                            {Number(value) === 1 ? "operation" : "operations"}
                            {["partial", "open"].includes(item.payload.state)
                              ? " · provisional"
                              : ""}
                          </span>
                        )}
                      />
                    }
                  />
                  {view === "line" ? (
                    <Area
                      type="monotone"
                      dataKey="count"
                      stroke="var(--color-count)"
                      fill={"url(#" + gradientId + ")"}
                      strokeWidth={1.75}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      connectNulls={false}
                      dot={({ cx, cy, index }) => {
                        const i = Number(index);
                        const isolated =
                          model.days[i]?.count != null &&
                          model.days[i - 1]?.count == null &&
                          model.days[i + 1]?.count == null;
                        return isolated ? (
                          <circle
                            key={i}
                            cx={cx}
                            cy={cy}
                            r={2.5}
                            fill="var(--color-count)"
                            stroke="var(--background)"
                            strokeWidth={1}
                          />
                        ) : (
                          <></>
                        );
                      }}
                      activeDot={{
                        r: 3.5,
                        fill: "var(--color-count)",
                        stroke: "var(--background)",
                        strokeWidth: 2,
                      }}
                      isAnimationActive={false}
                    />
                  ) : (
                    <Bar
                      dataKey="count"
                      fill={"url(#" + gradientId + "-bars)"}
                      radius={[2, 2, 0, 0]}
                      maxBarSize={12}
                      activeBar={{ fill: "var(--color-count)" }}
                      isAnimationActive={false}
                    >
                      {model.days.map((day) => (
                        <Cell
                          key={day.key}
                          fill={
                            partialPeriods.some(
                              (period) => period.x === day.key,
                            )
                              ? `url(#${gradientId}-partial)`
                              : `url(#${gradientId}-bars)`
                          }
                        />
                      ))}
                    </Bar>
                  )}
                  <PartialPeriodMarkers periods={partialPeriods} />
                </ComposedChart>
              </ChartContainer>
            </section>
          )}
        </div>
        {model && error && (
          <ActivityError
            title="Activity update unavailable"
            error={error}
            loading={loading}
            onRetry={() => onRetry?.()}
          />
        )}
        <div className="flex min-h-5 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-tertiary">
          <span
            title={
              complete
                ? "Active UTC days and operation success rate over the selected period"
                : "History coverage is incomplete; full-period totals are unavailable"
            }
          >
            {model?.activeDays == null
              ? "Partial history"
              : number(model.activeDays) + " active days"}
            {model?.successRate != null &&
              " · " +
                model.successRate.toLocaleString("en-GB", {
                  maximumFractionDigits: 1,
                }) +
                "%"}
            {model?.successRate != null && (
              <>
                <span className="sr-only"> operation success</span>
                <span aria-hidden="true" className="hidden min-[360px]:inline">
                  {" "}
                  success
                </span>
              </>
            )}
          </span>
          <span className="ml-auto flex items-center gap-3">
            {model && view === "calendar" && model.days.length <= 366 && (
              <CalendarLegend hatched={model.days.some((day) => day.count === null)} />
            )}
            <PartialPeriodNotice coverage={partialTail} compact />
          </span>
        </div>
      </div>
    </section>
    </Widget>
  );
});

/** The day calendar's key. It shares the widget's last line, so the days keep the height. */
function CalendarLegend({ hatched }: { hatched: boolean }) {
  return (
    <span className="flex items-center gap-1.5" data-slot="activity-calendar-legend">
      {hatched && <span className="mr-1.5">Hatched: unavailable</span>}
      <span>Less</span>
      <svg width="41" height="8" aria-hidden="true">
        {[0.24, 0.5, 0.75, 1].map((opacity, i) => (
          <rect key={opacity} x={i * 11} y="0" width="8" height="8" rx="2" fill="var(--primary)" fillOpacity={opacity} />
        ))}
      </svg>
      <span>More</span>
    </span>
  );
}
function ActivityCalendar({
  days,
  selected,
  onDay,
}: {
  days: AccountActivityDay[];
  selected: string;
  onDay: (day: string) => void;
}) {
  const pattern = useId().replaceAll(":", "");
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((previous) =>
        previous.width === width && previous.height === height
          ? previous
          : { width, height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [focus, setFocus] = useState("");
  // Rows share the height; columns share the width. A long period's columns are
  // never much narrower than its rows, so days stay near square and a narrow
  // screen scrolls back to older weeks instead of drawing slivers.
  const prefix = new Date(days[0].timestamp).getUTCDay(),
    weeks = Math.ceil((days.length + prefix) / 7),
    left = 31,
    height = Math.max(size.height || 88, 56),
    rowStep = (height - 20) / 7,
    width = Math.max(size.width || 544, days.length > 90 ? left + 24 + weeks * rowStep * NARROWEST_DAY : 0),
    columnStep = (width - left - 24) / weeks,
    cellWidth = Math.max(2, columnStep - 3),
    cellHeight = Math.max(2, rowStep - 3);
  // The newest week is in view whenever the drawing or its box changes width.
  useLayoutEffect(() => {
    const element = viewport.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [width, size.width, days.length]);
  const max = Math.max(1, ...days.map((d) => d.count ?? 0));
  const focused =
    focus && days.some((d) => d.key === focus) ? focus : days.at(-1)!.key;
  const description = (d: AccountActivityDay) =>
    d.key +
    " · " +
    (d.count === null
      ? "Aggregate coverage unavailable"
      : number(d.count) +
        " operations" +
        (["partial", "open"].includes(d.state) ? " · provisional" : ""));
  return (
    <div className="h-full min-h-0 overflow-x-auto" ref={viewport}>
      <svg
        viewBox={"0 0 " + width + " " + height}
        width={width}
        height={height}
        // No transition (the reduced-motion rule gives every element one), so the
        // new width is laid out before the newest week is scrolled into view.
        className="block transition-none"
        role="group"
        aria-label="Activity calendar. Arrow keys move between UTC days; Enter filters the activity list. Hatched days have unavailable aggregate coverage."
      >
        <defs>
          <pattern
            id={pattern}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M-1 1L1 -1 M0 5L5 0 M4 6L6 4"
              stroke="var(--border)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        {["Mon", "Wed", "Fri"].map((label, i) => (
          <text
            key={label}
            x="0"
            y={18 + (i * 2 + 1) * rowStep + cellHeight / 2 + 4}
            fontSize="12"
            fill="var(--muted-foreground)"
          >
            {label}
          </text>
        ))}
        {days.map((d, i) => {
          const col = Math.floor((prefix + i) / 7),
            row = (prefix + i) % 7,
            x = left + col * columnStep,
            y = 18 + row * rowStep;
          const month =
            i === 0 || (new Date(d.timestamp).getUTCDate() <= 7 && row === 0);
          const opacity = d.count
            ? Math.max(0.24, Math.ceil((d.count / max) * 4) / 4)
            : 1;
          return (
            <g key={d.key}>
              {month && (
                <text
                  x={x}
                  y="10"
                  fontSize="12"
                  fill="var(--muted-foreground)"
                >
                  {new Date(d.timestamp).toLocaleDateString("en-GB", {
                    month: "short",
                    timeZone: "UTC",
                  })}
                </text>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <rect
                    data-calendar-day={d.key}
                    x={x}
                    y={y}
                    width={cellWidth}
                    height={cellHeight}
                    rx="2"
                    role="button"
                    tabIndex={focused === d.key ? 0 : -1}
                    aria-label={description(d)}
                    aria-pressed={selected === d.key}
                    fill={
                      d.count === null
                        ? "url(#" + pattern + ")"
                        : d.count > 0
                          ? "var(--primary)"
                          : "var(--muted)"
                    }
                    fillOpacity={opacity}
                    stroke={
                      selected === d.key
                        ? "var(--foreground)"
                        : d.state === "open"
                          ? "var(--primary)"
                          : "var(--border)"
                    }
                    strokeWidth={
                      selected === d.key ? 2 : d.state === "open" ? 1.5 : 0.5
                    }
                    strokeDasharray={d.state === "open" ? "2 2" : undefined}
                    data-provisional={d.state === "open" ? "true" : undefined}
                    className="outline-none focus-visible:stroke-ring focus-visible:stroke-2"
                    onFocus={() => setFocus(d.key)}
                    onClick={() => onDay(d.key)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onDay(d.key);
                        return;
                      }
                      const offset = (
                        {
                          ArrowLeft: -7,
                          ArrowRight: 7,
                          ArrowUp: -1,
                          ArrowDown: 1,
                        } as Record<string, number>
                      )[event.key];
                      if (offset !== undefined) {
                        event.preventDefault();
                        const next =
                          days[
                            Math.max(0, Math.min(days.length - 1, i + offset))
                          ];
                        setFocus(next.key);
                        event.currentTarget.ownerSVGElement
                          ?.querySelector<SVGRectElement>(
                            '[data-calendar-day="' + next.key + '"]',
                          )
                          ?.focus();
                      }
                    }}
                  />
                </TooltipTrigger>
                <TooltipContent>{description(d)}</TooltipContent>
              </Tooltip>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Long histories use month columns and year rows, rather than thousands of overlapping daily cells. */
function MonthlyActivityCalendar({ days }: { days: AccountActivityDay[] }) {
  const focusKey = useId().replaceAll(":", "");
  const viewport = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 560, height: 144 }),
    [focus, setFocus] = useState("");
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    // Drawn in the box's own pixels, so the years fill its height instead of letterboxing.
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const groups = new Map<string, AccountActivityDay[]>();
  for (const day of days) {
    const key = day.key.slice(0, 7);
    const group = groups.get(key) ?? [];
    group.push(day);
    groups.set(key, group);
  }
  const months = [...groups].map(([key, rows]) => ({
    key,
    rows,
    count: rows.every((r) => r.count !== null)
      ? rows.reduce((n, r) => n + r.count!, 0)
      : null,
  }));
  const firstYear = Number(days[0].key.slice(0, 4)),
    lastYear = Number(days.at(-1)!.key.slice(0, 4)),
    years = lastYear - firstYear + 1;
  const left = 32,
    step = (width - left) / 12,
    row = Math.max(4, height - 24) / years,
    max = Math.max(1, ...months.map((m) => m.count ?? 0));
  const focused = months.some((m) => m.key === focus)
    ? focus
    : months.at(-1)!.key;
  return (
    <div ref={viewport} className="size-full">
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label="Monthly account activity. Columns are months, rows are years. Arrow keys explore months. Shorter periods show daily activity."
      >
        <defs>
          <pattern
            id={focusKey}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M-1 1L1 -1 M0 5L5 0 M4 6L6 4"
              stroke="var(--border)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        {Array.from({ length: 12 }, (_, m) => (
          <text
            key={m}
            x={left + m * step + step / 2}
            y={10}
            textAnchor="middle"
            fontSize={10}
            fill="var(--muted-foreground)"
          >
            {new Date(Date.UTC(2026, m, 1)).toLocaleDateString("en-GB", {
              month: "short",
              timeZone: "UTC",
            })}
          </text>
        ))}
        {/* Rows too short for a label each keep every other year, counted back from the latest. */}
        {Array.from({ length: years }, (_, i) => (row >= 12 || (years - 1 - i) % 2 === 0) && (
          <text
            key={i}
            x={0}
            y={20 + i * row + row / 2 + 3}
            fontSize={10}
            fill="var(--muted-foreground)"
          >
            {firstYear + i}
          </text>
        ))}
        {months.map((month, index) => {
          const open = month.rows.some((d) => d.state === "open"),
            label =
              new Date(month.key + "-01T00:00:00Z").toLocaleDateString(
                "en-GB",
                { month: "long", year: "numeric", timeZone: "UTC" },
              ) +
              ": " +
              (month.count === null
                ? "History unavailable"
                : number(month.count) + " operations") +
              " · " +
              month.rows[0].key +
              " – " +
              month.rows.at(-1)!.key +
              (open ? " · provisional" : "");
          return (
            <g key={month.key}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <rect
                    x={left + (Number(month.key.slice(5)) - 1) * step + 2}
                    y={20 + (Number(month.key.slice(0, 4)) - firstYear) * row}
                    width={Math.max(2, step - 4)}
                    height={Math.max(4, row - 2)}
                    rx={2}
                    fill={
                      month.count === null
                        ? `url(#${focusKey})`
                        : month.count
                          ? "var(--primary)"
                          : "var(--muted)"
                    }
                    fillOpacity={
                      month.count
                        ? Math.max(0.24, Math.ceil((month.count / max) * 4) / 4)
                        : 1
                    }
                    stroke={open ? "var(--primary)" : "var(--border)"}
                    strokeDasharray={open ? "2 2" : undefined}
                    strokeWidth={open ? 1.5 : 0.5}
                    tabIndex={focused === month.key ? 0 : -1}
                    data-month={month.key}
                    role="img"
                    aria-label={label}
                    className="outline-none focus-visible:stroke-ring focus-visible:stroke-2"
                    onFocus={() => setFocus(month.key)}
                    onKeyDown={(event) => {
                      const offset = (
                        {
                          ArrowLeft: -1,
                          ArrowRight: 1,
                          ArrowUp: -12,
                          ArrowDown: 12,
                        } as Record<string, number>
                      )[event.key];
                      if (offset !== undefined) {
                        event.preventDefault();
                        const next =
                          months[
                            Math.max(
                              0,
                              Math.min(months.length - 1, index + offset),
                            )
                          ];
                        setFocus(next.key);
                        event.currentTarget.ownerSVGElement
                          ?.querySelector<SVGRectElement>(
                            `[data-month="${next.key}"]`,
                          )
                          ?.focus();
                      }
                    }}
                  />
                </TooltipTrigger>
                <TooltipContent>{label}</TooltipContent>
              </Tooltip>
              {row > 24 && step > 30 && (
                <text
                  x={left + (Number(month.key.slice(5)) - 1) * step + step / 2}
                  y={
                    20 +
                    (Number(month.key.slice(0, 4)) - firstYear) * row +
                    row / 2 +
                    4
                  }
                  textAnchor="middle"
                  fontSize={11}
                  className="font-mono tabular-nums"
                  pointerEvents="none"
                  aria-hidden="true"
                  fill={
                    month.count &&
                    Math.ceil((month.count / max) * 4) / 4 >= 0.75
                      ? "var(--primary-foreground)"
                      : "var(--foreground)"
                  }
                >
                  {month.count === null ? "—" : compact(month.count)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Read failure in QueryError's shape: Info icon and an outline "Try again". */
function ActivityError({
  title,
  error,
  loading,
  onRetry,
  className,
}: {
  title: string;
  error: string;
  loading?: boolean;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <Alert variant="destructive" className={className}>
      <Info />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {error}
        {onRetry && (
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => onRetry()}
          >
            <RefreshCw data-icon="inline-start" />
            Try again
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
