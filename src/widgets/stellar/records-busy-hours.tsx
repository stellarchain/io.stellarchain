"use client";

import { Grid20Filled } from "@fluentui/react-icons";
import { ChartNoAxesColumn } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { formatExactCount, type AnalyticsAggregate } from "@/lib/analytics-aggregates";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { cn } from "@/registry/antuikit/lib/utils";
import { META, StatusPill } from "./_parts";

type Hours = Extract<AnalyticsAggregate, { kind: "hours" }>;
type Update = (values: Record<string, string | null>) => void;
export const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** A mean per hour with grouping; very small means keep enough digits to be non-zero. */
const formatHourlyMean = (value: string, maximumFractionDigits = 2) => {
  const mean = Number(value);
  return mean.toLocaleString("en-GB", mean > 0 && mean < 0.01 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits });
};

/** Stellar · extra large. Average operations by weekday and UTC hour as a heat grid; the busiest hour is selected, and a click or the arrow keys read any other hour. */
export function RecordsBusyHoursWidget({ index, data, loading, error, update }: { index?: number; data?: Hours; loading: boolean; error?: string; update: Update }) {
  const params = useSearchParams(),
    grid = useRef<HTMLDivElement>(null);
  const cells = data?.cells ?? [];
  // Shade by rank among the covered hours: one extreme hour would otherwise
  // flatten every other cell to the same tone. Exact means stay in the readout.
  const ranked = [...new Set(cells.map((cell) => cell.mean_count_per_hour).filter((mean): mean is string => mean !== null).map(Number))].sort((x, y) => x - y);
  const rank = new Map(ranked.map((mean, position) => [mean, ranked.length > 1 ? position / (ranked.length - 1) : 1]));
  const peak = cells.reduce((best, cell, i) => (Number(cell.mean_count_per_hour ?? -1) > Number(cells[best]?.mean_count_per_hour ?? -1) ? i : best), 0);
  const requested = params.has("weekday") && params.has("hour") ? Number(params.get("weekday")) * 24 + Number(params.get("hour")) : -1;
  const at = Number.isInteger(requested) && requested >= 0 && requested < 168 ? requested : peak;
  const selected = cells[at];
  const hasData = cells.some((cell) => cell.mean_count_per_hour !== null);
  const select = (next: number) => update({ weekday: String(cells[next].weekday - 1), hour: String(cells[next].hour) });
  const hourLabel = (hour: number) => String(hour).padStart(2, "0") + ":00";
  return (
    <Widget size="xlarge" index={index}>
      <div className="flex min-h-0 flex-1 flex-col" aria-label="Hourly operation activity" role="group">
        <WidgetHeader
          icon={<Grid20Filled />}
          tint="var(--ios-orange)"
          title={<h2>When the network is busiest</h2>}
          subtitle="Average operations by weekday and UTC hour"
          extra={data && !data.complete && <StatusPill tone="yellow">{data.observedOnly ? "Observed hours" : "Incomplete"}</StatusPill>}
        />
        {loading ? (
          <div className="skeleton mt-3 min-h-0 flex-1 rounded-xl" role="status" aria-label="Loading hourly activity" />
        ) : !data || !hasData ? (
          <RecordEmpty
            title={error ? "Hourly activity unavailable" : "No complete observations"}
            description={error ?? "Try another date range."}
            icon={<ChartNoAxesColumn />}
            className="min-h-0 flex-1 py-6"
          />
        ) : (
          <>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1" role="status">
              <span className="text-[28px] leading-none font-semibold tracking-tight text-heading tabular">{selected.mean_count_per_hour === null ? "—" : formatHourlyMean(selected.mean_count_per_hour)}</span>
              <span className="text-[12px] text-tertiary">
                / hour · {WEEK[selected.weekday - 1]} {hourLabel(selected.hour)} UTC{at === peak && requested < 0 ? " · busiest hour" : ""}
              </span>
            </div>
            <div className="mt-2 min-h-0 flex-1 overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-ios-blue" tabIndex={0} role="region" aria-label="Hourly activity heatmap">
              <div
                ref={grid}
                className="grid h-full min-w-[34rem] grid-cols-[1.75rem_repeat(24,minmax(0,1fr))] grid-rows-[0.875rem_repeat(7,minmax(0,1fr))] gap-[3px]"
                role="group"
                aria-label={`Average ${data.measure} by weekday and UTC hour. Use arrow keys to inspect hours.`}
              >
                <span aria-hidden className="text-[11px] leading-[14px] text-tertiary">
                  UTC
                </span>
                {Array.from({ length: 24 }, (_, hour) => (
                  <span key={hour} aria-hidden className="text-center text-[11px] leading-[14px] text-tertiary tabular">
                    {hour % 3 === 0 ? String(hour).padStart(2, "0") : ""}
                  </span>
                ))}
                {WEEK.map((day, weekday) => (
                  <div key={day} className="contents">
                    <span aria-hidden className="flex items-center text-[11px] text-tertiary">
                      {day}
                    </span>
                    {cells.slice(weekday * 24, weekday * 24 + 24).map((cell, hour) => {
                      const cellIndex = weekday * 24 + hour;
                      const mean = cell.mean_count_per_hour;
                      const intensity = 0.14 + (rank.get(Number(mean ?? 0)) ?? 0) * 0.86;
                      return (
                        <Tooltip key={cellIndex} title={`${day} ${hourLabel(cell.hour)} UTC · ${mean === null ? "no complete observations" : formatHourlyMean(mean) + " / hour"}`}>
                          <button
                            type="button"
                            data-hour-cell={cellIndex}
                            tabIndex={cellIndex === at ? 0 : -1}
                            aria-pressed={cellIndex === at}
                            aria-label={`${day} ${cell.hour}:00 UTC, ${mean === null ? "no complete observations" : formatHourlyMean(mean, 3) + " average " + data.measure}`}
                            onClick={() => select(cellIndex)}
                            onKeyDown={(event) => {
                              const offset = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -24, ArrowDown: 24 } as Record<string, number>)[event.key];
                              if (offset === undefined) return;
                              event.preventDefault();
                              const next = Math.max(0, Math.min(167, cellIndex + offset));
                              select(next);
                              grid.current?.querySelectorAll<HTMLButtonElement>("[data-hour-cell]")[next]?.focus();
                            }}
                            className={cn(
                              "min-h-0 min-w-0 cursor-pointer rounded-[4px] outline-none transition-transform duration-150 hover:scale-110 focus-visible:ring-2 focus-visible:ring-ios-blue",
                              cellIndex === at && "ring-sel ring-2 ring-inset",
                            )}
                            style={{ background: mean === null ? "var(--ant-color-fill-tertiary)" : `color-mix(in oklab, var(--ios-orange) ${intensity * 100}%, var(--widget-surface))` }}
                          />
                        </Tooltip>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <p className={cn(META, "mt-1.5")}>Shade ranks the covered hours from quietest to busiest · snapshot #{formatExactCount(data.watermark.through_ledger)} · counts include operations in failed transactions</p>
          </>
        )}
      </div>
    </Widget>
  );
}
