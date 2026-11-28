"use client";

import { CalendarLtr20Filled } from "@fluentui/react-icons";
import { PREVIEW_UPTIME } from "@/lib/preview/network";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, PreviewPill, UNIT } from "./_parts";

// Two decimals once a tenth would round a dip away: 99.98%, never "100.0%".
const percent = (value: number) => (value === 1 ? "100%" : `${(value * 100).toFixed(value >= 0.9995 ? 2 : 1)}%`);
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Stellar · large, PREVIEW (R-NET-3). Each organisation's availability over
 * thirty UTC days: one cell a day, its height and colour the share of that
 * day's ledgers its validators voted on, then the thirty-day figure. The live
 * page can say who led a ledger; who voted on every ledger needs validator
 * telemetry. Sample data until it is served.
 */
export function ValidatorsUptimePreviewWidget({ index }: { index?: number }) {
  const overall = mean(PREVIEW_UPTIME.map((organisation) => mean(organisation.days)));
  const dipped = PREVIEW_UPTIME.filter((organisation) => organisation.days.some((day) => day < 0.999)).length;
  return (
    <Widget size="large" index={index} label="Validator availability (preview, sample data)">
      <WidgetHeader icon={<CalendarLtr20Filled />} tint="var(--ios-teal)" title="Availability" subtitle="Ledgers voted on · 30 UTC days" extra={<PreviewPill requirement="R-NET-3" />} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className={`${HERO} tabular`}>{percent(overall)}</span>
        <span className={UNIT}>voted</span>
        <span className={`${META} ml-auto`}>
          {dipped} of {PREVIEW_UPTIME.length} dipped
        </span>
      </div>
      <ul className="mt-2 flex min-h-0 flex-1 flex-col" aria-label="Sample organisations and their daily availability">
        {PREVIEW_UPTIME.map((organisation) => (
          <li key={organisation.name} className="flex min-h-0 flex-1 items-center gap-3 border-t-[0.5px] border-split text-[12px] leading-4">
            <span className="w-24 shrink-0 truncate font-medium text-heading @max-[419px]:w-20">{organisation.name}</span>
            <span aria-hidden className="flex h-3.5 min-w-0 flex-1 items-end gap-[2px]">
              {organisation.days.map((day, at) => (
                <i key={at} className={`min-w-0 flex-1 rounded-[1.5px] ${day >= 0.999 ? "bg-ios-teal" : day === 0 ? "bg-ios-red" : "bg-ios-orange"}`} style={{ height: day === 0 ? "2px" : `${Math.max(20, Math.round(day * 100))}%` }} />
              ))}
            </span>
            <span className="w-11 shrink-0 text-right text-secondary tabular">{percent(mean(organisation.days))}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 flex items-center justify-between gap-2 border-t-[0.5px] border-split pt-1 text-[10px] leading-[14px] text-tertiary">
        <span className="shrink-0">30 days ago</span>
        <span className="truncate">height is the day&apos;s share · orange is a partial day</span>
        <span className="shrink-0">yesterday</span>
      </p>
    </Widget>
  );
}
