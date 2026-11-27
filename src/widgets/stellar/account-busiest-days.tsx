"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { AccountActivityChartModel } from "@/lib/account-activity";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, Placeholder } from "./_parts";

const dayLabel = (key: string) => new Date(key + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Stellar · medium. The four busiest UTC days of the selected period as bars scaled to the busiest, sharing the cell's height; press a day to filter the activity list to it. */
export function AccountBusiestDaysWidget({ index, model, loading, unavailable, selectedDay, onDay }: { index?: number; model?: AccountActivityChartModel; loading: boolean; /** The activity read failed, as opposed to being paused or rate-limited. */ unavailable?: boolean; selectedDay: string; onDay: (day: string) => void }) {
  const top = (model?.days ?? [])
    .filter((day): day is typeof day & { count: number } => day.count !== null && day.count > 0)
    .sort((a, b) => b.count - a.count || b.timestamp - a.timestamp)
    .slice(0, 4);
  const max = top[0]?.count ?? 1;
  return (
    <Widget size="medium" index={index} label="Busiest days">
      <WidgetHeader icon={<Flash20Filled />} tint="var(--ios-pink)" title="Busiest days" subtitle="Press a day to filter the list" />
      {top.length ? (
        <ul className="mt-1.5 flex min-h-0 flex-1 flex-col">
          {top.map((day, i) => (
            <li key={day.key} className={cn("flex min-h-0 flex-1 items-stretch", i > 0 && "border-t-[0.5px] border-split")}>
              <button
                type="button"
                onClick={() => onDay(day.key)}
                aria-pressed={selectedDay === day.key}
                aria-label={`${dayLabel(day.key)}: ${number(day.count)} operations. Filter the activity list to this day.`}
                className={cn(
                  "-mx-2 flex min-h-[30px] w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-[8px] px-2 text-left outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ios-blue",
                  selectedDay === day.key && "bg-fill-tertiary",
                )}
              >
                <span className="w-[92px] shrink-0 text-[12px] text-secondary tabular">{dayLabel(day.key)}</span>
                <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary">
                  <motion.span
                    className="block h-full rounded-full bg-ios-pink"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(4, (day.count / max) * 100)}%` }}
                    transition={{ delay: entranceDelay(index) + i * 0.08, type: "spring", stiffness: 90, damping: 20 }}
                  />
                </span>
                <span className="w-12 shrink-0 text-right text-[13px] font-semibold text-heading tabular">{number(day.count)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-1.5 flex min-h-0 flex-1 flex-col justify-end">{!model && loading ? <Placeholder className="min-h-0 w-full flex-1 rounded-xl" /> : <p className="text-[12px] leading-relaxed text-tertiary">{model ? "No operations were recorded in this period." : unavailable ? "Activity is unavailable for this period." : "Waiting for this period's activity."}</p>}</div>
      )}
    </Widget>
  );
}
