"use client";

import { ArrowTrending20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import type { Collection } from "@/lib/explorer-discovery";
import { feeShare, groupDigits } from "@/lib/fee-market";
import { formatUtcDay } from "@/lib/date-format";
import { feeDays, type FeeDay } from "@/lib/network-facts";
import { stroopsToXlm } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

const DAYS = 30,
  W = 300,
  H = 56;
type Level = "p50" | "p90" | "p99";
const bigger = (a: string, b: string) => (BigInt(a) >= BigInt(b) ? a : b);
const smaller = (a: string, b: string) => (BigInt(a) <= BigInt(b) ? a : b);

/** One percentile as line segments; a day without a value breaks the line instead of being bridged. */
function segments(days: FeeDay[], level: Level, low: string, high: string) {
  const runs: string[] = [];
  let run: string[] = [];
  days.forEach((day, i) => {
    const fee = day[level];
    if (fee === null) {
      if (run.length) runs.push(run.join(" "));
      run = [];
      return;
    }
    const x = (i / (days.length - 1)) * W,
      y = H - 3 - feeShare(fee, low, high) * (H - 6);
    // A lone day still shows: a short dash instead of an invisible point.
    run.push(`${run.length ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}${days[i + 1]?.[level] == null && !run.length ? ` l0.01 0` : ""}`);
  });
  if (run.length) runs.push(run.join(" "));
  return runs.join(" ");
}

/**
 * Stellar · medium. Fee percentiles on each of the last thirty completed UTC
 * days, from Orion's daily fee statistics: the median as the line, the 90th
 * percentile lighter and the 99th dashed, on a log scale. The figure is the
 * newest completed day's median; unreported days break the lines.
 */
export function NetworkFeeDaysWidget({ index }: { index?: number }) {
  const read = useExplorerRead<Collection<unknown>>(`/statistics/fees?limit=${DAYS + 1}&order=desc`, { refreshInterval: 600_000 });
  const days = useMemo(() => feeDays(read.data?._embedded?.records, DAYS, read.updatedAt), [read.data, read.updatedAt]);
  const latest = days.at(-1);
  const values = days.flatMap((day) => [day.p50, day.p90, day.p99].filter((fee): fee is string => fee !== null));
  const low = values.reduce(smaller, values[0] ?? "1"),
    high = values.reduce(bigger, values[0] ?? "1");
  const reported = days.filter((day) => day.p50 !== null).length;
  const loading = read.loading && !read.data;
  return (
    <Widget size="medium" index={index} label="Fees by day">
      <WidgetHeader
        icon={<ArrowTrending20Filled />}
        tint="var(--ios-purple)"
        title="Fees by day"
        subtitle={latest ? `${formatUtcDay(latest.day)} · completed UTC days` : "Completed UTC days"}
        extra={<OpenLink href="/analytics/fees/p50" label="Open fee analytics" />}
      />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {latest?.p50 ? <span className={`${HERO} tabular`} title={`${stroopsToXlm(latest.p50)} XLM`}>{groupDigits(latest.p50)}</span> : loading ? <Placeholder className="h-7 w-16" /> : <span className={HERO}>—</span>}
        <span className={`${UNIT} whitespace-nowrap`}>
          stroops<span className="@max-[319px]:hidden"> median</span>
        </span>
        <span className={`${META} ml-auto`}>
          {latest ? [latest.p90 && `p90 ${groupDigits(latest.p90)}`, latest.p99 && `p99 ${groupDigits(latest.p99)}`].filter(Boolean).join(" · ") : loading ? "Reading daily statistics" : (read.error ?? "No completed day reported")}
        </span>
      </div>
      <div className="relative mt-2 min-h-0 flex-1" role="img" aria-label={latest ? `Daily fee percentiles for ${reported} of ${DAYS} days ending ${formatUtcDay(latest.day)}, in stroops on a log scale` : "Fees by day"}>
        {values.length > 0 && (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <path d={segments(days, "p99", low, high)} fill="none" stroke="var(--ios-purple)" strokeOpacity={0.55} strokeWidth={1} strokeDasharray="3 3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={segments(days, "p90", low, high)} fill="none" stroke="var(--ios-purple)" strokeOpacity={0.45} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={segments(days, "p50", low, high)} fill="none" stroke="var(--ios-purple)" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      <p className="mt-1 flex items-center justify-between gap-2 text-[10px] leading-[14px] text-tertiary">
        <span className="shrink-0">{days[0] ? formatUtcDay(days[0].day) : ""}</span>
        <span className="truncate">
          {latest && reported < DAYS ? (
            `${reported} of ${DAYS} days reported`
          ) : (
            <>
              <span className="@max-[319px]:hidden">line median · light p90 · dashed p99 · </span>log scale
            </>
          )}
        </span>
        <span className="shrink-0">{latest ? formatUtcDay(latest.day) : ""}</span>
      </p>
    </Widget>
  );
}
