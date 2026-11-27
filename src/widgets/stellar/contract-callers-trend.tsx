"use client";

import { People20Filled } from "@fluentui/react-icons";
import type { ContractDay } from "@/lib/contract-analytics";
import { compact } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ChangePill, HERO, META, Placeholder, Spark, UNIT } from "./_parts";

const dayLabel = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Stellar · medium. Distinct accounts calling one contract per UTC day: the latest complete day against the day before, the month's peak, and the daily line. Days without a caller count stay gaps. */
export function ContractCallersTrendWidget({ index, days, loading }: { index?: number; days: ContractDay[]; loading: boolean }) {
  const complete = days.filter((day) => day.complete && day.callers !== null);
  const latest = complete.at(-1),
    previous = complete.at(-2);
  const change = latest && previous && previous.callers ? ((latest.callers! - previous.callers) / previous.callers) * 100 : null;
  const peak = complete.reduce<ContractDay | null>((best, day) => (!best || day.callers! > best.callers! ? day : best), null);
  return (
    <Widget size="medium" index={index} label="Callers per day, last 30 days">
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Callers per day" subtitle={latest ? `Distinct accounts · ${dayLabel(latest.date)}` : "Distinct accounts"} extra={<ChangePill value={change} />} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-20" /> : latest ? <AnimatedNumber value={latest.callers!} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} /> : <span className={HERO}>—</span>}
        <span className={UNIT}>accounts</span>
      </div>
      <p className={META}>{loading ? "Loading daily history…" : peak ? `Peak ${compact(peak.callers!)} on ${dayLabel(peak.date)}` : "No caller counts in this range"}</p>
      <Spark values={days.map((day) => (day.complete ? day.callers : null))} tint="var(--ios-teal)" index={index} height={56} />
    </Widget>
  );
}
