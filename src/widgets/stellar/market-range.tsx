"use client";

import { ArrowsBidirectional20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { marketRange, type AssetMarket } from "@/lib/asset-markets";
import { marketDisplayDecimal } from "@/lib/market-detail";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { Figure } from "./_markets-parts";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Stellar · medium. The 24h low-to-high range as a track: how wide the range
 * is, where the last price sits in it, and markers for the 24h open and VWAP.
 * Hover a marker for its exact value.
 */
export function MarketRangeWidget({ index, row, base, quote, loading }: { index?: number; row?: AssetMarket; base: string; quote: string; loading: boolean }) {
  const range = row ? marketRange(row) : null;
  const low = range ? Number(range.low) : 0,
    high = range ? Number(range.high) : 0;
  const width = range && low > 0 ? ((high - low) / low) * 100 : null;
  const at = (value: string | null | undefined) => (range && value != null && high > low && Number.isFinite(Number(value)) ? clamp((Number(value) - low) / (high - low)) : null);
  const marks = [
    { key: "open", label: "24h open", value: row?.open_24h ?? null, at: at(row?.open_24h), tone: "bg-[var(--ant-color-text-tertiary)]" },
    { key: "vwap", label: "24h VWAP", value: row?.vwap_24h ?? null, at: at(row?.vwap_24h), tone: "bg-ios-orange" },
  ].filter((mark) => mark.at !== null);
  const unit = `${quote} per ${base}`;
  return (
    <Widget size="medium" index={index} label="24h price range">
      <WidgetHeader icon={<ArrowsBidirectional20Filled />} tint="var(--ios-teal)" title="24h range" subtitle={`Low to high · ${unit}`} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-24" /> : width === null ? <span className={HERO}>—</span> : <Figure value={width / 100} format={{ style: "percent", maximumFractionDigits: 2 }} className={HERO} />}
        <span className={UNIT}>wide</span>
      </div>
      <p className={META}>{loading ? "Reading the range…" : range ? `Last sits ${(range.position * 100).toFixed(0)}% up the range` : "24h low and high are unavailable"}</p>
      <div className="mt-auto flex flex-col gap-1.5" role="img" aria-label={range ? `24h low ${range.low}, high ${range.high}, last ${range.price} ${unit}` : "24h range unavailable"}>
        <div className="relative h-2 rounded-full bg-fill-secondary">
          {range && (
            <>
              <motion.span
                className="absolute inset-y-0 left-0 origin-left rounded-full bg-ios-teal/50"
                style={{ width: `${range.position * 100}%` }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }}
              />
              {marks.map((mark) => (
                <Tooltip key={mark.key} title={`${mark.label}: ${mark.value} ${quote}`}>
                  <span className={`absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-widget-surface ${mark.tone}`} style={{ left: `${mark.at! * 100}%` }} />
                </Tooltip>
              ))}
              <motion.span
                className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ios-teal ring-[3px] ring-widget-surface"
                initial={{ left: "0%" }}
                animate={{ left: `${range.position * 100}%` }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }}
              />
            </>
          )}
        </div>
        <div className="flex justify-between gap-2 text-[11px] leading-none text-tertiary tabular">
          <span title={range?.low}>{range ? marketDisplayDecimal(range.low, 12) : "low —"}</span>
          {marks.length > 0 && (
            <span className="hidden items-center gap-2 min-[420px]:flex">
              {marks.map((mark) => (
                <span key={mark.key} className="inline-flex items-center gap-1">
                  <span aria-hidden="true" className={`h-2 w-[3px] rounded-full ${mark.tone}`} />
                  {mark.key === "open" ? "open" : "VWAP"}
                </span>
              ))}
            </span>
          )}
          <span title={range?.high}>{range ? marketDisplayDecimal(range.high, 12) : "high —"}</span>
        </div>
      </div>
    </Widget>
  );
}
