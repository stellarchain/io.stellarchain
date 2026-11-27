"use client";

import { Scales20Filled } from "@fluentui/react-icons";
import { depthAmount } from "@/components/explorer/market-depth";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, SplitBar } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

/**
 * Stellar · medium. Order-book notional within 2% of the midpoint: the share
 * that is bids as the hero, bids against asks as a split bar, and both amounts.
 * It reads the same book snapshot as the order book it sits under.
 */
export function MarketBookDepthWidget({
  index,
  depth,
  quote,
  loading,
  unavailable,
  limit,
  className,
}: {
  index?: number;
  depth: { bid: number; ask: number; bidComplete: boolean; askComplete: boolean } | null;
  quote: string;
  loading: boolean;
  /** Why there is no depth, when the book could not be read. */
  unavailable?: string;
  /** Levels read per side; a band cut by it reports a lower bound. */
  limit: number;
  className?: string;
}) {
  const total = depth ? depth.bid + depth.ask : 0;
  const share = depth && total > 0 ? depth.bid / total : null;
  return (
    <Widget size="medium" index={index} label="Order book depth within 2% of the midpoint" className={className}>
      <WidgetHeader icon={<Scales20Filled />} tint="var(--ios-green)" title="Depth ±2%" subtitle={`Notional in ${quote} around the mid`} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading ? <Placeholder className="h-7 w-20" /> : share === null ? <span className={HERO}>—</span> : <Figure value={share} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} />}
        <span className={UNIT}>bids</span>
      </div>
      <p className={META} title={`Notional within 2% of the midpoint, from up to ${limit} levels per side; ≥ marks a lower bound where that limit cuts through the band.`}>
        {loading ? "Reading the order book…" : depth ? (total > 0 ? `Within 2% of the mid · up to ${limit} levels a side` : "No orders rest within 2% of the mid") : (unavailable ?? "Needs a bid and an ask to measure from")}
      </p>
      <div className="mt-auto flex flex-col gap-1.5">
        <SplitBar
          index={index}
          className="h-2.5"
          parts={
            depth
              ? [
                  { key: "bids", label: "Bids", value: depth.bid, color: "var(--ios-green)" },
                  { key: "asks", label: "Asks", value: depth.ask, color: "var(--ios-red)" },
                ]
              : []
          }
        />
        {depth && (
          <dl className="flex justify-between gap-2 text-[11px] leading-none tabular">
            <div className="flex items-baseline gap-1">
              <dt className="text-tertiary">
                <span className="sr-only">Depth ±2% · </span>Bids
              </dt>
              <dd className="font-semibold text-ios-green">{depthAmount(depth.bid, depth.bidComplete)}</dd>
            </div>
            <div className="flex items-baseline gap-1">
              <dt className="text-tertiary">
                <span className="sr-only">Depth ±2% · </span>Asks
              </dt>
              <dd className="font-semibold text-ios-red">{depthAmount(depth.ask, depth.askComplete)}</dd>
            </div>
          </dl>
        )}
      </div>
    </Widget>
  );
}
