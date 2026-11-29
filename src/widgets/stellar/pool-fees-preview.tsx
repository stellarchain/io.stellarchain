"use client";

import { Savings20Filled } from "@fluentui/react-icons";
import { PREVIEW_POOL_FEES_30D as SAMPLE } from "@/lib/preview/markets";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, PreviewPill, UNIT } from "./_parts";

const MOST = Math.max(...SAMPLE.feesUsd);
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

/**
 * Stellar · medium · preview (R-MKT-3). What a pool earned its share holders:
 * swap fees by day and the yield they imply on the pool's liquidity. The
 * model needs reconciled daily fees and liquidity coverage alongside the
 * available pool and trade evidence. Every value here is a sample.
 */
export function PoolFeesPreviewWidget({ index }: { index?: number }) {
  return (
    <Widget size="medium" index={index} label="Fee yield over 30 days, preview with sample data">
      <WidgetHeader icon={<Savings20Filled />} tint="var(--ios-green)" title="Fee yield" subtitle="Swap fees paid to share holders · 30 days" extra={<PreviewPill requirement="R-MKT-3" />} />
      <div className="mt-2 flex min-h-0 flex-1 items-stretch gap-4">
        <div className="flex w-[11.5rem] shrink-0 flex-col justify-center">
          <div className="flex items-baseline gap-1">
            <span className={`${HERO} tabular`}>{SAMPLE.yieldPctYear}%</span>
            <span className={UNIT}>a year</span>
          </div>
          <p className={META}>{usd.format(SAMPLE.feesUsd30d)} in fees</p>
          <p className={META}>
            {usd.format(SAMPLE.volumeUsd30d)} volume · {SAMPLE.swaps30d.toLocaleString("en-US")} swaps
          </p>
        </div>
        <div aria-hidden="true" className="flex min-w-0 flex-1 items-end gap-[2px]">
          {SAMPLE.feesUsd.map((fees, day) => (
            <span key={day} className="min-w-0 flex-1 rounded-[2px] bg-ios-green" style={{ height: `${Math.max(8, (fees / MOST) * 100)}%`, opacity: day === SAMPLE.feesUsd.length - 1 ? 1 : 0.45 }} />
          ))}
        </div>
      </div>
    </Widget>
  );
}
