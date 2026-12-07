"use client";

import { formatUtcDay } from "@/lib/date-format";
import type { Format } from "@number-flow/react";
import { useState } from "react";
import { AssetIcon } from "@/components/explorer/asset-icon";
import { priceDayLabel, type MarketRow } from "@/components/explorer/asset-market-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Segmented } from "@/widgets/stellar/_controls";
import { ChangePill, OpenLink, Placeholder, UNIT } from "./_parts";
import { TrendArea } from "./_assets-parts";

const day = (date: string) => formatUtcDay(date + "T00:00:00Z");
/** Four to six significant digits below one, two to four decimals above. */
export const priceFormat = (value: number): Format =>
  value >= 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 4 } : { minimumSignificantDigits: 4, maximumSignificantDigits: 6 };

/** Stellar · large. XLM's daily DEX reference price in USDC: rolling digits over an edge-to-edge line for 7 or 30 days; move across the line to read a day, and gaps stay gaps. */
export function AssetXlmPriceWidget({
  index,
  native,
  period,
  onPeriod,
  loading,
}: {
  index?: number;
  native: MarketRow;
  period: number;
  onPeriod: (period: 7 | 30) => void;
  loading: boolean;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = native.series.map((point) => ({ label: point.date, value: point.value, provisional: point.provisional }));
  const focus = hovered !== null && points[hovered]?.value !== null ? points[hovered] : null;
  const latest = [...points].reverse().find((point) => point.value !== null) ?? null;
  const shown = focus ?? latest;
  const first = points[0],
    last = points.at(-1);
  const priceDay = priceDayLabel(native.priceDay);
  return (
    <Widget size="large" index={index}>
      <div role="region" aria-label="Stellar Lumens market overview" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader
          icon={<AssetIcon asset="XLM" className="size-7" />}
          tint="var(--chip-bg)"
          title="Stellar Lumens"
          subtitle="XLM · daily DEX reference"
          extra={
            <div className="flex shrink-0 items-center gap-1.5">
              <Segmented size="small" aria-label="XLM price period" value={period === 30 ? "30D" : "7D"} onChange={(value) => onPeriod(value === "30D" ? 30 : 7)} options={["7D", "30D"]} />
              <OpenLink href="/assets/XLM" label="Explore Stellar Lumens" />
            </div>
          }
        />
        <div className="mt-3 flex items-baseline gap-1.5">
          {loading && !shown ? (
            <Placeholder className="h-[34px] w-40" />
          ) : shown ? (
            <AnimatedNumber value={shown.value!} format={priceFormat(shown.value!)} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
          ) : (
            <span className="text-[34px] leading-none font-semibold tracking-tight text-heading">—</span>
          )}
          <span className={UNIT}>USDC</span>
        </div>
        <div className="mt-1.5 flex h-5 items-center gap-2 text-[11px] text-tertiary tabular">
          {focus ? (
            <span>
              {day(focus.label)} · UTC{focus.provisional ? " · provisional" : ""}
            </span>
          ) : (
            <>
              <ChangePill animate="roll" value={native.change} />
              {/* The figure is a completed day's reference, not this moment's: the line names the day. */}
              <span className="truncate">
                {native.change === null ? "Comparison unavailable" : `over ${period} days`}
                {priceDay ? ` · to ${priceDay}` : ""}
              </span>
            </>
          )}
        </div>
        {loading && !latest ? (
          <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
        ) : latest ? (
          <TrendArea
            points={points}
            tint="var(--ios-blue)"
            index={index}
            hovered={hovered}
            onHover={setHovered}
            minSpan={0.02}
            axis
            className="-mx-4 mt-3 min-h-0 flex-1"
            label={`${period} day XLM daily reference price in USDC; missing dates remain gaps`}
          />
        ) : (
          <p className="mt-3 flex min-h-0 flex-1 items-center justify-center rounded-xl bg-fill-quaternary text-center text-[11px] text-tertiary">Reference history unavailable</p>
        )}
        <div className="-mx-4 -mb-4 flex justify-between px-4 pt-1.5 pb-3 text-[10px] leading-none text-tertiary tabular">
          <span>{first ? day(first.label) : "—"}</span>
          <span>{last ? day(last.label) : "—"}</span>
        </div>
      </div>
    </Widget>
  );
}
