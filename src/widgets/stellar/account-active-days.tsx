"use client";

import { CalendarLtr20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { AccountActivityChartModel } from "@/lib/account-activity";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { FactRow } from "./_accounts-parts";
import { entranceDelay, META, Placeholder } from "./_parts";

const R = 30,
  C = 2 * Math.PI * R;
const dayLabel = (key: string) => new Date(key + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** What the period's days say beyond the count; only for a period whose every day is known. */
function rhythm(model: AccountActivityChartModel) {
  let streak = 0,
    longest = 0,
    last: string | null = null;
  for (const day of model.days) {
    if (day.count === null) return null;
    streak = day.count > 0 ? streak + 1 : 0;
    longest = Math.max(longest, streak);
    if (day.count > 0) last = day.key;
  }
  return { longest, last };
}

/**
 * Stellar · small. On how many UTC days of the selected period the account was
 * active, as a ring over the period's length. A cell wide enough also reads the
 * rhythm: the longest run of active days, the last active day and the
 * operations per active day.
 */
export function AccountActiveDaysWidget({ index, model, loading, unavailable }: { index?: number; model?: AccountActivityChartModel; loading: boolean; /** The activity read failed. A paused or rate-limited read is not a failure: the shell's shared notice speaks for it. */ unavailable?: boolean }) {
  const days = model?.days.length ?? 0;
  const active = model?.activeDays ?? null;
  const share = active !== null && days > 0 ? Math.min(1, active / days) : null;
  const facts = model && active !== null ? rhythm(model) : null;
  const perDay = active && model?.operations != null ? model.operations / active : null;
  return (
    <Widget size="small" index={index} label="Active days">
      <WidgetHeader icon={<CalendarLtr20Filled />} tint="var(--ios-orange)" title="Active days" subtitle="In this period" />
      {/* The body is the container, not the widget: the shared header sizes itself by the board. */}
      <div className="@container/w flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 items-stretch gap-5">
        <div className="flex min-w-0 flex-1 flex-col items-center @[268px]/w:w-[112px] @[268px]/w:flex-none">
          <div className="relative mt-auto grid size-[84px] place-items-center">
            <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90" aria-hidden>
              <circle cx="36" cy="36" r={R} fill="none" strokeWidth="6" className="stroke-fill-secondary" />
              <motion.circle
                cx="36"
                cy="36"
                r={R}
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                stroke="var(--ios-orange)"
                strokeDasharray={C}
                initial={{ strokeDashoffset: C }}
                animate={{ strokeDashoffset: C * (1 - (share ?? 0)) }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
              />
            </svg>
            <span className="relative text-[22px] leading-none font-semibold tracking-tight text-heading">
              {active !== null ? <AnimatedNumber value={active} format={active >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : undefined} /> : !model && loading ? <Placeholder className="h-[22px] w-10" /> : "—"}
            </span>
          </div>
          <p className={`${META} mt-auto max-w-full text-center`} title={active === null && model ? "History coverage is incomplete; full-period totals are unavailable" : undefined}>
            {active !== null ? `of ${number(days)} days` : model ? "Partial history" : loading ? "Loading activity…" : unavailable ? "Activity unavailable" : "Waiting for activity"}
          </p>
        </div>
        <ul className="hidden min-w-0 flex-1 flex-col justify-end @[268px]/w:flex" aria-label="Activity rhythm">
          <FactRow first label="Share of days" value={share !== null ? (share * 100).toFixed(share > 0 && share < 0.1 ? 1 : 0) + "%" : "—"} />
          <FactRow label="Longest run" value={facts ? `${number(facts.longest)} ${facts.longest === 1 ? "day" : "days"}` : "—"} />
          <FactRow label="Last active" value={facts?.last ? dayLabel(facts.last) : "—"} />
          <FactRow label="Per active day" value={perDay !== null ? `${perDay.toLocaleString("en-US", { maximumFractionDigits: 1 })} ops` : "—"} />
        </ul>
      </div>
      </div>
    </Widget>
  );
}
