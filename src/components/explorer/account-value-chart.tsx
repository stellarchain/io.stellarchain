"use client";

import { EXPLORER_NETWORK, IS_MAINNET } from "@/lib/orion-origin.mjs";

import { formatUtcDay } from "@/lib/date-format";
import { useId } from "react";
import { Area, CartesianGrid, ComposedChart, XAxis, YAxis } from "recharts";
import { ChartLine, Info, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { useAccountValueHistory } from "@/hooks/use-account-value-history";
import type { AccountHistoryWindow } from "@/lib/account-history-range";
import {
  accountValueSummary,
  exactHistoryValue,
  formatValueUnits,
  type ValueHistoryPoint,
} from "@/lib/account-value-history";
import {
  calendarPeriodCoverage,
  type PartialPeriodAnnotation,
} from "@/lib/chart-periods";
import { compact } from "@/lib/stellar-model";
import {
  PartialPeriodMarkers,
  PartialPeriodNotice,
} from "./chart-period-annotations";
import { DataLine20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";

const dateLabel = (value: string, year = false) =>
  formatUtcDay(value + "T00:00:00Z", year);
const clock = (value: string) =>
  new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }) + " UTC";

export function AccountValueChart({
  id,
  now,
  span = 0,
  selected,
  rangeError,
  index,
}: {
  /** Position in the board, for the widget's entrance. */
  index?: number;
  id: string;
  now: number;
  span?: number;
  selected?: AccountHistoryWindow | null;
  rangeError?: string;
}) {
  const days = [0, 30, 90, 365].includes(span) ? span : 0;
  const read = useAccountValueHistory(id, now, days, selected),
    data = read.data;
  const error = rangeError ?? (read.rateLimited ? undefined : read.error);
  const gradient = useId().replaceAll(":", "") + "-account-value";
  const summary = data ? accountValueSummary(data) : null;
  const latest = summary?.latest,
    valued = summary?.valuedDays ?? 0;
  const change = summary?.changeUnits ?? null;
  const changeSign = change !== null && change > BigInt("0") ? "+" : "";
  const changeExact = changeSign + formatValueUnits(change);
  // Compact the display only; the summary and expanded value remain decimal-safe.
  const changeLabel =
    change !== null &&
    (change >= BigInt("1000000000000000000000000") ||
      change <= BigInt("-1000000000000000000000000"))
      ? changeSign + compact(Number(change) / 1e18).replace(/^-/, "−")
      : changeExact;
  const pending = IS_MAINNET && !data && !error;
  const length = data?.points.length ?? days;
  const coverage =
    latest?.state === "open"
      ? calendarPeriodCoverage(
          latest.date,
          latest.date,
          "1d",
          data!.snapshot.closed_at.slice(0, 10),
          true,
        )
      : null;
  const open: PartialPeriodAnnotation | undefined =
    coverage && latest
      ? {
          ...coverage,
          x: latest.date,
          value: latest.coordinate,
          description:
            dateLabel(latest.date, true) +
            ": provisional estimate through " +
            clock(data!.snapshot.closed_at) +
            ". The final daily value may change.",
        }
      : undefined;
  const ticks = data?.points
    .filter((point, i, points) => {
      if (i === 0 || i === points.length - 1) return true;
      const date = new Date(point.date + "T00:00:00Z");
      return length > 730
        ? date.getUTCMonth() === 0 && date.getUTCDate() === 1
        : length > 90
          ? date.getUTCDate() === 1 && date.getUTCMonth() % 2 === 0
          : length > 30
            ? date.getUTCDate() === 1
            : i % 7 === 0;
    })
    .map((point) => point.date);
  const latestValue = summary?.latestUnits != null ? Number(summary.latestUnits) / 1e18 : null;
  return (
    <Widget size="large" index={index}>
    <section
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      role="region"
      aria-label="Account value over time"
      data-slot="account-value-chart"
    >
      <WidgetHeader
        icon={<DataLine20Filled />}
        tint="var(--ios-green)"
        title={
          <h3 title="Historical classic balances: dated DEX rates into XLM and daily Orion CEX XLM/USD close. A reference estimate, not an execution price.">
            Value · USD estimate
          </h3>
        }
        subtitle={latest ? dateLabel(latest.date, true) + (latest.state === "open" ? " · provisional" : "") : "Daily reference"}
      />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1" title={summary?.latestUnits != null ? formatValueUnits(summary.latestUnits) + " USD estimated" : undefined}>
        {latestValue !== null ? (
          <>
            <span className="text-[18px] leading-none font-medium text-tertiary">≈</span>
            {latestValue < 1e6 ? (
              <span className="truncate text-[28px] leading-none font-semibold tracking-tight text-heading tabular">{formatValueUnits(summary!.latestUnits)}</span>
            ) : (
              <AnimatedNumber value={latestValue} format={{ notation: "compact", maximumFractionDigits: 2 }} className="text-[28px] leading-none font-semibold tracking-tight text-heading" />
            )}
          </>
        ) : pending ? (
          <Skeleton className="h-7 w-28" />
        ) : (
          <span className="text-[28px] leading-none font-semibold tracking-tight text-heading">—</span>
        )}
      </div>
      <div className="mt-2 flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {error && (
          <Alert variant="destructive">
            <Info />
            <AlertTitle>
              {data ? "History update unavailable" : "Value unavailable"}
            </AlertTitle>
            <AlertDescription>
              {error}
              {!rangeError && <Button
                variant="outline"
                size="sm"
                disabled={read.refreshing}
                onClick={read.retry}
              >
                <RefreshCw data-icon="inline-start" />
                Try again
              </Button>}
            </AlertDescription>
          </Alert>
        )}
        {pending ? (
          <div className="relative min-h-0 flex-1">
            <Skeleton className="size-full" />
            <div className="absolute inset-0 flex items-center justify-center">
              <Spinner aria-label="Loading account value history" />
            </div>
          </div>
        ) : data && valued > 0 ? (
          <ChartContainer
            config={{
              coordinate: { label: "Account value", color: "var(--primary)" },
            }}
            className="aspect-auto min-h-0 w-full flex-1"
            role="group"
            aria-label={
              "Daily account value in USD. " +
              valued +
              " of " +
              data.points.length +
              " days valued. Gaps represent unavailable full valuations."
            }
          >
            <ComposedChart
              accessibilityLayer
              data={data.points}
              margin={{ top: 8, right: 18, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--color-coordinate)"
                    stopOpacity={0.22}
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--color-coordinate)"
                    stopOpacity={0.015}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                strokeDasharray="3 3"
                stroke="var(--border)"
              />
              <XAxis
                dataKey="date"
                ticks={ticks}
                interval="preserveStartEnd"
                minTickGap={28}
                axisLine={false}
                tickLine={false}
                tickMargin={8}
                fontSize={11}
                tickFormatter={(value) =>
                  new Date(String(value) + "T00:00:00Z").toLocaleDateString(
                    "en-GB",
                    {
                      month: "short",
                      ...(length > 730
                        ? { year: "numeric" }
                        : length > 90
                          ? value === data.points[0].date ||
                            value === data.points.at(-1)!.date
                            ? { year: "2-digit" }
                            : {}
                          : { day: "numeric" }),
                      timeZone: "UTC",
                    },
                  )
                }
              />
              <YAxis
                domain={[0, "auto"]}
                axisLine={false}
                tickLine={false}
                width={52}
                tickCount={3}
                tickMargin={8}
                fontSize={11}
                tickFormatter={(value) =>
                  value !== 0 && Math.abs(value) < 0.01
                    ? Number(value).toPrecision(2)
                    : compact(value)
                }
              />
              <ChartTooltip
                cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
                content={
                  <ChartTooltipContent
                    className="max-w-80"
                    labelFormatter={(_label, payload) => {
                      const point = payload[0]?.payload as
                        ValueHistoryPoint | undefined;
                      return point
                        ? dateLabel(point.date, true) +
                            (point.state === "open" ? " · Provisional" : "")
                        : "Account value";
                    }}
                    formatter={(_v, _name, item) => {
                      const point = item.payload as ValueHistoryPoint;
                      return (
                        <div className="flex min-w-0 flex-col gap-1">
                          <span className="break-all font-mono tabular-nums">
                            {point.value === null
                              ? "Unavailable"
                              : exactHistoryValue(point.value) + " USD"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {point.priced_asset_count} /{" "}
                            {point.held_asset_count} holdings priced
                          </span>
                          {!!point.carried_price_count && (
                            <span className="max-w-60 whitespace-normal text-xs text-muted-foreground">
                              {point.carried_price_count} carried prices ·
                              oldest{" "}
                              {point.oldest_price_date &&
                                dateLabel(point.oldest_price_date, true)}
                            </span>
                          )}
                          {point.state === "open" && (
                            <span className="text-xs text-muted-foreground">
                              Provisional through{" "}
                              {clock(data.snapshot.closed_at)}
                            </span>
                          )}
                        </div>
                      );
                    }}
                  />
                }
              />
              <Area
                type="monotone"
                dataKey="coordinate"
                stroke="var(--color-coordinate)"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill={"url(#" + gradient + ")"}
                dot={valued === 1 ? { r: 3 } : false}
                activeDot={{
                  r: 3.5,
                  fill: "var(--color-coordinate)",
                  stroke: "var(--background)",
                  strokeWidth: 2,
                }}
                connectNulls={false}
                isAnimationActive={false}
              />
              <PartialPeriodMarkers periods={open ? [open] : []} />
            </ComposedChart>
          </ChartContainer>
        ) : (
          !error && (
            <RecordEmpty
              title={IS_MAINNET ? "No fully valued days" : "Historical USD estimates unavailable"}
              description={IS_MAINNET ? "Historical balances or prices are unavailable for this period." : `Stellar ${EXPLORER_NETWORK.label} balances have no exchange price.`}
              icon={<ChartLine />}
              className="min-h-0 flex-1 gap-2 py-2"
            />
          )
        )}
        <div className="flex min-h-5 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-tertiary">
          {data && change === null && valued < data.points.length ? (
            <span title="Full valuations are unavailable on some selected dates; gaps are not zeroes.">
              {valued} / {data.points.length} days valued
            </span>
          ) : (
            <dl>
              <div className="flex items-baseline gap-1.5">
                <dt className="order-2 text-xs text-muted-foreground">
                  change
                </dt>
                <dd className="whitespace-nowrap font-mono text-xs font-medium tabular-nums">
                  {pending ? (
                    <Skeleton className="h-5 w-24" />
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span
                          tabIndex={0}
                          className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={changeExact + " USD period change"}
                        >
                          {changeLabel}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-64">
                        <p className="font-mono tabular-nums">
                          {changeExact} USD
                        </p>
                        <p>
                          Last selected day minus first. Includes transfers,
                          trades, fees and price movements; this is not an
                          investment return.
                        </p>
                      </TooltipContent>
                    </Tooltip>
                  )}
                </dd>
              </div>
            </dl>
          )}
          <PartialPeriodNotice coverage={open} compact />
          {IS_MAINNET && <p className="line-clamp-2 w-full text-[10px] leading-snug text-tertiary" title="Daily USD reference: dated DEX conversion into XLM × Orion CEX daily close. Open-day prices are provisional; missing conversion rates remain gaps.">Daily USD reference: dated DEX conversion into XLM × Orion CEX daily close. Open-day prices are provisional; missing conversion rates remain gaps.</p>}
        </div>
      </div>
    </section>
    </Widget>
  );
}
