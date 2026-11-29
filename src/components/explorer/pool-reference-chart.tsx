"use client";

import { formatUtcDay } from "@/lib/date-format";
import { useCallback, useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartNoAxesCombined } from "lucide-react";
import { compact } from "@/lib/stellar-model";
import { DataLine20Filled } from "@fluentui/react-icons";
import { Card } from "@/components/ui/card";
import { WidgetHeader } from "@/motion/widget";
import { BoardCell } from "@/widgets/stellar/_markets-parts";
import { HERO, META, Placeholder, UNIT } from "@/widgets/stellar/_parts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { marketLabel } from "@/lib/market-identity";
import {
  assetCode,
  formatPrice,
} from "@/lib/explorer-discovery";
import { QueryError } from "./discovery-ui";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useHistoryScope } from "@/hooks/use-history-scope";
import { controlledHistoryRead } from "@/lib/history-control";
import {
  loadPairHistory,
  PRICE_RANGES,
  WEEK,
  type PriceRange,
} from "@/lib/asset-price-history";

/**
 * The pair's DEX reference price as the board's lead chart: a grid cell with
 * the widget anatomy (header, hero figure, edge chart) on a card surface, so
 * its period control and states keep their roles.
 */
export function PoolReferenceChart({
  base,
  counter,
  index,
  className,
}: {
  base: string;
  counter: string;
  /** Position on the board, for the entrance stagger. */
  index?: number;
  /** The cell's grid spans. */
  className?: string;
}) {
  const [period, setPeriod] = useState<PriceRange>("30");
  const gradient = useId().replaceAll(":", "");
  // The global VWAP summary omits some pairs. Read this exact pair for every
  // range, independently of the separate reserve-valuation summary.
  const long = period !== "7" && period !== "30";
  const historyKey = `pair-history:${base}:${counter}:${period}`;
  const readHistory = useHistoryScope(historyKey);
  const loader = useCallback(
    (fresh: boolean) => readHistory(control => loadPairHistory(
      base, counter, period, Date.now(), controlledHistoryRead(control, path => cachedRead(path, fresh)),
    )),
    [base, counter, period, readHistory],
  );
  const history = useExplorerQuery(historyKey, loader, { refreshInterval: 300000 });
  const weekly = history.data?.resolution === WEEK;
  const points = history.data?.points ?? [];
  const { loading, error, retry } = history;
  const observed = points.filter((point) => point.value !== null);
  const last = observed.at(-1);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <BoardCell index={index} className={className}>
      <Card className="h-full min-w-0 gap-0 py-0">
        <div className="flex min-h-0 flex-1 flex-col p-4">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div className="min-w-[12rem] flex-1">
              <WidgetHeader
                icon={<DataLine20Filled />}
                tint="var(--ios-blue)"
                title={<h2 className="inline">DEX reference price</h2>}
                subtitle={`${marketLabel({ base, counter })} · ${weekly ? "weekly" : "daily"} VWAP on this pair${points[0] ? ` · since ${formatUtcDay(points[0].date, true)}` : ""}`}
              />
            </div>
            <ToggleGroup type="single" variant="outline" size="sm" aria-label="Reference price period" value={period} onValueChange={(v) => v && setPeriod(v as PriceRange)}>
              {PRICE_RANGES.map((r) => (
                <ToggleGroupItem key={r.value} value={r.value} aria-label={r.value === "all" ? "All history" : r.label}>
                  {r.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          {loading ? (
            <Placeholder className="mt-3 h-[46px] w-48" />
          ) : (
            <div className="mt-3 flex min-w-0 flex-col">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1 tabular">
                <span className={HERO}>{formatPrice(last?.value ?? null)}</span>
                <span className={UNIT}>
                  {assetCode(counter)} per {assetCode(base)}
                </span>
              </p>
              <p className={META}>
                {last
                  ? `Last observed ${formatUtcDay(last.date, true)} · UTC${last.provisional || last.date === today ? (weekly ? " · partial week" : " · partial day") : ""}`
                  : error
                    ? "Price history unavailable"
                    : "No quote returned in this window"}
                {history.data && ` · ${observed.length}/${points.length} ${weekly ? "weeks" : "days"} observed`}
              </p>
            </div>
          )}
          {error && (
            <div className="mt-2">
              <QueryError error={error} retry={retry} />
            </div>
          )}
          {history.data?.complete === false && <p className="mt-1 text-[11px] leading-4 text-tertiary">Historical price coverage is incomplete.</p>}
          {loading ? (
            <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
          ) : !observed.length ? (
            error ? null : (
              <RecordEmpty
                title="No reference prices returned"
                description="No pair quote was returned for this period; reported reserves are shown beside it."
                icon={<ChartNoAxesCombined />}
                className="min-h-0 flex-1 py-2"
              />
            )
          ) : (
            <ChartContainer
              className="mt-2 aspect-auto min-h-0 w-full flex-1"
              role="img"
              aria-label={`${assetCode(base)} price in ${assetCode(counter)}. ${observed.length} of ${points.length} ${weekly ? "weeks" : "days"} observed; missing dates are gaps.`}
              config={{
                value: { label: assetCode(counter), color: "var(--ios-blue)" },
              }}
            >
              <AreaChart data={points} accessibilityLayer margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--ant-color-split)" strokeDasharray="3 5" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={40} tickMargin={8} tickFormatter={(date) => formatUtcDay(date, long)} />
                <YAxis
                  orientation="right"
                  tickLine={false}
                  axisLine={false}
                  width={62}
                  tickMargin={8}
                  tickCount={4}
                  domain={[0, "auto"]}
                  // Axis labels are a visual scale; large values go compact so they fit a phone. Exact values stay in the tooltip.
                  tickFormatter={(value) => (Math.abs(Number(value)) >= 1e6 ? compact(Number(value)) : formatPrice(Number(value)))}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      hideIndicator
                      labelFormatter={(date) => formatUtcDay(String(date), true)}
                      formatter={(value) => (
                        <span className="font-mono">
                          {formatPrice(Number(value))} {assetCode(counter)}
                        </span>
                      )}
                    />
                  }
                />
                <Area
                  type="linear"
                  dataKey="value"
                  stroke="var(--color-value)"
                  strokeWidth={2}
                  fill={`url(#${gradient})`}
                  connectNulls={false}
                  isAnimationActive={false}
                  dot={observed.length > 60 ? false : { r: 2, strokeWidth: 0, fill: "var(--color-value)" }}
                  activeDot={{ r: 4 }}
                />
              </AreaChart>
            </ChartContainer>
          )}
          <p className="mt-2 truncate text-[10px] leading-none text-tertiary" title="Missing dates remain gaps.">
            {weekly ? "Weekly" : "Daily"} market reference, not this pool’s execution price. Missing dates remain gaps.
          </p>
        </div>
      </Card>
    </BoardCell>
  );
}
