"use client";

import { CalendarLtr20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META } from "./_parts";
import { MiniBars } from "./_analytics-parts";

/** Stellar · small. Records added to the list over the last two weeks: the count as rolling digits over a bar for each day. */
export function WatchlistAddedWidget({ index, days, undated }: { index?: number; /** Records added on each of the last 14 days, oldest first. */ days: number[]; /** Watched records that carry no date. */ undated: number }) {
  const recent = days.reduce((sum, count) => sum + count, 0);
  return (
    <Widget size="small" index={index} label="Added lately">
      <WidgetHeader icon={<CalendarLtr20Filled />} tint="var(--ios-green)" title="Added lately" subtitle="Last 14 days" />
      <div className="mt-2.5">
        <AnimatedNumber value={recent} className={HERO} />
      </div>
      <p className={META}>{undated ? `${undated} more without a date` : recent === 1 ? "record added" : "records added"}</p>
      <MiniBars className="mt-auto" index={index} values={days} marked={recent ? days.lastIndexOf(Math.max(...days)) : undefined} tint="var(--ios-green)" />
    </Widget>
  );
}
