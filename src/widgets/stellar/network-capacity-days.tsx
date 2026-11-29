"use client";

import { DataUsage20Filled } from "@fluentui/react-icons";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { formatUtcDay } from "@/lib/date-format";
import { NETWORK_STATISTICS_DAYS as DAYS, parseNetworkCapacityDays, type CapacityDay } from "@/lib/network-facts";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "./_controls";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

const percent = (value: number) => `${Math.round(value * 100)}%`;

function describeCapacityDay({ day, mean, peak }: CapacityDay) {
  const measurements = [
    mean === null ? null : `mean ${percent(mean)}`,
    peak === null ? null : `fullest ledger ${percent(peak)}`,
  ].filter(Boolean);
  return `${formatUtcDay(day)} · ${measurements.length ? measurements.join(", ") : "not reported"}`;
}

/**
 * Stellar · medium. How full ledgers were on each of the last thirty completed
 * UTC days: the mean as a solid bar inside the day's fullest ledger. The figure
 * is the newest completed day; a day the source did not report stays empty.
 */
export function NetworkCapacityDaysWidget({ index }: { index?: number }) {
  const read = useExplorerRead(`/statistics/ledgers?limit=${DAYS + 1}&order=desc`, { refreshInterval: 600_000, decode: parseNetworkCapacityDays });
  const days = read.data ?? [];
  const latest = days.at(-1);
  const reported = days.filter(day => day.mean !== null || day.peak !== null).length;
  const loading = read.loading && !read.data;
  return (
    <Widget size="medium" index={index} label="Ledger capacity by day">
      <WidgetHeader
        icon={<DataUsage20Filled />}
        tint="var(--ios-mint)"
        title="Capacity by day"
        subtitle={latest ? `${formatUtcDay(latest.day)} · completed UTC days` : "Completed UTC days"}
        extra={<OpenLink href="/analytics/ledgers/capacity-utilization" label="Open capacity analytics" />}
      />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {latest?.mean != null ? <AnimatedNumber value={latest.mean} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} /> : loading ? <Placeholder className="h-7 w-16" /> : <span className={HERO}>—</span>}
        <span className={UNIT}>mean</span>
        <span className={`${META} ml-auto`}>{latest?.peak != null ? `fullest ledger ${percent(latest.peak)}` : loading ? "Reading daily statistics" : (read.error ?? (latest ? "Fullest ledger unavailable" : "No completed day reported"))}</span>
      </div>
      <div className="mt-2 flex min-h-0 flex-1 items-stretch gap-[3px]" role="img" aria-label={latest ? `Mean and peak ledger capacity for ${reported} of ${DAYS} days ending ${formatUtcDay(latest.day)}` : "Ledger capacity by day"}>
        {days.map((day) => (
          <Tooltip key={day.day} title={describeCapacityDay(day)}>
            <span className="relative min-w-0 flex-1 overflow-hidden rounded-[3px] bg-fill-quaternary">
              {day.peak !== null && <span className="absolute inset-x-0 bottom-0 rounded-[3px] bg-ios-mint/30" style={{ height: `${Math.min(100, day.peak * 100)}%` }} />}
              {day.mean !== null && <span className="absolute inset-x-0 bottom-0 rounded-[3px] bg-ios-mint" style={{ height: `${Math.max(4, Math.min(100, day.mean * 100))}%` }} />}
            </span>
          </Tooltip>
        ))}
      </div>
      <p className="mt-1 flex items-center justify-between gap-2 text-[10px] leading-[14px] text-tertiary">
        <span className="shrink-0">{days[0] ? formatUtcDay(days[0].day) : ""}</span>
        <span className="truncate">{latest && reported < DAYS ? `${reported} of ${DAYS} days reported` : "solid mean · light fullest ledger"}</span>
        <span className="shrink-0">{latest ? formatUtcDay(latest.day) : ""}</span>
      </p>
    </Widget>
  );
}
