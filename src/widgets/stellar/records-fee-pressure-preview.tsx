"use client";

import { Money20Filled } from "@fluentui/react-icons";
import { PREVIEW_FEE_PRESSURE } from "@/lib/preview/records";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, PreviewPill, smoothPath, UNIT } from "./_parts";

const W = 300,
  H = 60;
// Fees span four orders of magnitude, so the axis is logarithmic: 100 stroops to 0.2 XLM.
const y = (stroops: number) => H - 3 - ((Math.log10(Math.max(100, stroops)) - 2) / 4.3) * (H - 6);

/**
 * Stellar · medium, PREVIEW (R-REC-1). What a transaction paid per operation, day
 * by day: the band runs from the 10th to the 90th percentile, the line is the
 * median and the dashed line the 99th. Sample data until Orion keeps fee
 * percentiles by day; live fee statistics cover only the last five ledgers.
 */
export function RecordsFeePressurePreviewWidget({ index }: { index?: number }) {
  const days = PREVIEW_FEE_PRESSURE;
  const x = (i: number) => (i / (days.length - 1)) * W;
  const line = (pick: (day: (typeof days)[number]) => number) => smoothPath(days.map((day, i) => [x(i), y(pick(day))]));
  const band = `${line((day) => day.p90)} L${W} ${y(days.at(-1)!.p10)} ${[...days].reverse().map((day, i) => `L${x(days.length - 1 - i).toFixed(2)} ${y(day.p10).toFixed(2)}`).join(" ")} Z`;
  const last = days.at(-1)!;
  const surge = days.filter((day) => day.p50 > 100).length;
  return (
    <Widget size="medium" index={index} label="Fee pressure by day (preview, sample data)">
      <WidgetHeader icon={<Money20Filled />} tint="var(--ios-purple)" title="Fee pressure" subtitle="Fee per operation · UTC days" extra={<PreviewPill requirement="R-REC-1" />} />
      <div className="@container mt-2.5 flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-2 @min-[34rem]:flex-row @min-[34rem]:items-stretch @min-[34rem]:gap-6">
          <div className="shrink-0 @min-[34rem]:w-44">
            <div className="flex items-baseline gap-1.5">
              <span className={`${HERO} tabular`}>{number(last.p50)}</span>
              <span className={UNIT}>stroops median</span>
            </div>
            <p className={META}>
              p90 {number(last.p90)} · p99 {number(last.p99)}
            </p>
            <p className={`${META} hidden @min-[34rem]:block`}>{surge} of {days.length} days above the base fee</p>
          </div>
          <div className="relative min-h-0 min-w-0 flex-1">
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
              <path d={band} fill="var(--ios-purple)" fillOpacity={0.22} />
              <path d={line((day) => day.p99)} fill="none" stroke="var(--ios-purple)" strokeOpacity={0.55} strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              <path d={line((day) => day.p50)} fill="none" stroke="var(--ios-purple)" strokeWidth={1.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
        </div>
        <p className="mt-1.5 flex items-center justify-between gap-2 text-[11px] leading-4 text-tertiary">
          <span>{days.length} days ago</span>
          <span className="truncate">band p10–p90 · line median · dashed p99 · log scale</span>
          <span>yesterday</span>
        </p>
      </div>
    </Widget>
  );
}
