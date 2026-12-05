"use client";

import { DataHistogram20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { contractBucketStatusLabel, type ContractDay } from "@/lib/contract-analytics";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { ChangePill, HERO, OpenLink, Placeholder, UNIT } from "./_parts";

const dayLabel = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const total = (days: ContractDay[]) => days.reduce((sum, day) => sum + (day.calls ?? 0), 0);

/**
 * Stellar · extra-large. One contract's calls per UTC day over the last thirty
 * days: a bar a day, failed calls in red on top, today's open day lighter.
 * Hover or drag across the bars to read a day. Days Orion has not indexed stay
 * empty slots. The pill compares the last seven complete days with the seven before.
 */
export function ContractHistoryWidget({ index, id, days, loading, error }: { index?: number; id: string; days: ContractDay[]; loading: boolean; error?: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const known = days.filter((day) => day.calls !== null);
  const max = Math.max(1, ...known.map((day) => day.calls ?? 0));
  const complete = known.filter((day) => day.complete);
  const last = complete.slice(-7),
    before = complete.slice(-14, -7);
  const change = last.length === 7 && before.length === 7 && total(before) > 0 ? ((total(last) - total(before)) / total(before)) * 100 : null;
  const selected = days.find((day) => day.date === picked) ?? days.at(-1) ?? null;
  const scrub = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const at = Math.min(days.length - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * days.length)));
    if (days[at]) setPicked(days[at].date);
  };
  const ticks = days.length ? [days[0], days[Math.floor((days.length - 1) / 2)], days[days.length - 1]] : [];
  return (
    <Widget size="xlarge" index={index} label="Calls per day, last 30 days">
      <WidgetHeader
        icon={<DataHistogram20Filled />}
        tint="var(--ios-blue)"
        title="Calls per day"
        subtitle="Last 30 days · UTC · today is provisional"
        extra={<OpenLink href={"/contracts/" + id + "/insights"} label="Open contract analytics" />}
      />
      <div className="mt-2.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        {loading ? <Placeholder className="h-7 w-28" /> : known.length ? <AnimatedNumber value={total(known)} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} /> : <span className={HERO}>—</span>}
        <span className={UNIT}>calls</span>
        {change !== null && (
          <span title="The last seven complete days against the seven before them" className="inline-flex items-center gap-1.5">
            <ChangePill value={change} />
            <span className="text-[11px] text-tertiary">week on week</span>
          </span>
        )}
      </div>
      {loading ? (
        <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
      ) : !known.length ? (
        <p className="m-auto max-w-[36ch] text-center text-[12px] leading-[17px] text-tertiary">{error ? "Daily history is unavailable right now." : "No calls are indexed for the last thirty days."}</p>
      ) : (
        <>
          <div
            className="mt-3 flex min-h-0 flex-1 touch-pan-y items-end gap-[3px] @max-[420px]:gap-px"
            role="img"
            aria-label={`Calls per day from ${dayLabel(days[0].date)} to ${dayLabel(days[days.length - 1].date)}: ${number(total(known))} calls, most ${number(max)} in a day`}
            onPointerMove={scrub}
            onPointerDown={scrub}
            onPointerLeave={(event) => event.pointerType === "mouse" && setPicked(null)}
          >
            {days.map((day) => {
              const calls = day.calls,
                failedShare = calls && day.failed ? (day.failed / calls) * 100 : 0;
              return (
                <div key={day.date} className="flex h-full min-w-0 flex-1 items-end">
                  {calls === null ? (
                    <span className="h-full w-full rounded-[3px] bg-[repeating-linear-gradient(135deg,var(--ant-color-fill-tertiary)_0_3px,transparent_3px_6px)]" />
                  ) : (
                    <span
                      className={cn("flex w-full flex-col overflow-hidden rounded-t-[3px] transition-opacity duration-mid", selected?.date === day.date ? "opacity-100" : day.complete ? "opacity-70" : "opacity-40")}
                      style={{ height: `${Math.max(2, (calls / max) * 100)}%` }}
                    >
                      <span className="w-full bg-ios-red" style={{ height: `${failedShare}%` }} />
                      <span className="w-full flex-1 bg-ios-blue" />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-[10px] leading-4 text-tertiary tabular" aria-hidden>
            {ticks.map((day, at) => (
              <span key={day.date + at}>{dayLabel(day.date)}</span>
            ))}
          </div>
          <dl className="mt-1.5 flex min-h-[18px] min-w-0 items-baseline gap-x-3 overflow-hidden border-t-[0.5px] border-split pt-2 text-[11px] leading-[18px] whitespace-nowrap" aria-live="polite">
            {selected && (
              <>
                <div>
                  <dt className="sr-only">Day</dt>
                  <dd className="font-semibold text-heading tabular">{dayLabel(selected.date)}</dd>
                </div>
                {selected.calls === null ? (
                  <dd className="text-tertiary">not indexed yet</dd>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1">
                      <dd className="font-medium text-heading tabular">{number(selected.calls)}</dd>
                      <dt className="text-secondary">calls</dt>
                    </div>
                    {selected.failed !== null && (
                      <div className="flex items-baseline gap-1">
                        <dd className={cn("font-medium tabular", selected.failed ? "text-ios-red" : "text-heading")}>{number(selected.failed)}</dd>
                        <dt className="text-secondary">failed</dt>
                      </div>
                    )}
                    {selected.callers !== null && (
                      <div className="flex items-baseline gap-1 @max-[420px]:hidden">
                        <dd className="font-medium text-heading tabular">{number(selected.callers)}</dd>
                        <dt className="text-secondary">callers</dt>
                      </div>
                    )}
                    {(() => {
                      const status = contractBucketStatusLabel(selected.complete, selected.coverageReason);
                      return status ? <dd className="text-tertiary @max-[420px]:hidden">{status}</dd> : null;
                    })()}
                  </>
                )}
              </>
            )}
          </dl>
        </>
      )}
    </Widget>
  );
}
