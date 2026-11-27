"use client";

import { ArrowTrendingLines20Filled } from "@fluentui/react-icons";
import { PREVIEW_MARKET_LIQUIDITY_24H as SAMPLE } from "@/lib/preview/markets";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, PreviewPill, UNIT } from "./_parts";

const HOURS = SAMPLE.spreadBps.length;
const DEEPEST = Math.max(...SAMPLE.bid.map((bid, hour) => bid + SAMPLE.ask[hour]));
const WIDEST = Math.max(...SAMPLE.spreadBps);
const LINE = SAMPLE.spreadBps.map((bps, hour) => `${hour + 0.5},${(100 - (bps / WIDEST) * 82).toFixed(1)}`).join(" ");

/**
 * Stellar · medium · preview (R-MKT-2). How a market's liquidity held up over a
 * day: bid and ask depth within 2% of the mid as hourly columns, under the
 * spread as a line. Orion serves the order book as it is now, with no history,
 * so every value here is sample data. Written to run the full row.
 */
export function MarketLiquidityPreviewWidget({ index }: { index?: number }) {
  return (
    <Widget size="medium" index={index} label="Spread and depth over 24 hours, preview with sample data">
      <WidgetHeader icon={<ArrowTrendingLines20Filled />} tint="var(--ios-orange)" title="Spread and depth" subtitle="Hourly · last 24 hours" extra={<PreviewPill requirement="R-MKT-2" />} />
      <div className="mt-2 flex min-h-0 flex-1 items-stretch gap-4">
        <div className="flex w-[9.5rem] shrink-0 flex-col justify-center">
          <div className="flex items-baseline gap-1">
            <span className={`${HERO} tabular`}>{SAMPLE.medianSpreadBps}</span>
            <span className={UNIT}>bps median</span>
          </div>
          <p className={META}>
            Widest {SAMPLE.widestSpreadBps} bps · {SAMPLE.widestAt}
          </p>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] leading-none text-tertiary">
            <span className="flex items-center gap-1"><span aria-hidden="true" className="size-1.5 rounded-full bg-ios-green" />Bids</span>
            <span className="flex items-center gap-1"><span aria-hidden="true" className="size-1.5 rounded-full bg-ios-red" />Asks</span>
            <span className="flex items-center gap-1"><span aria-hidden="true" className="h-[2px] w-2.5 rounded-full bg-ios-orange" />Spread</span>
          </p>
        </div>
        <div aria-hidden="true" className="relative min-w-0 flex-1">
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {SAMPLE.bid.map((bid, hour) => (
              <span key={hour} className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[2px]" style={{ height: `${((bid + SAMPLE.ask[hour]) / DEEPEST) * 62}%` }}>
                <span className="bg-ios-red/55" style={{ flexGrow: SAMPLE.ask[hour] }} />
                <span className="bg-ios-green/55" style={{ flexGrow: bid }} />
              </span>
            ))}
          </div>
          <svg viewBox={`0 0 ${HOURS} 100`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline points={LINE} fill="none" stroke="var(--ios-orange)" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      </div>
    </Widget>
  );
}
