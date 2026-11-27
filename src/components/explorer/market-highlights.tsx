"use client";

import type { AssetMarket } from "@/lib/asset-markets";
import { MarketActivityWidget } from "@/widgets/stellar/market-activity";
import { MarketMoversWidget } from "@/widgets/stellar/market-movers";
import { MarketQuotesWidget } from "@/widgets/stellar/market-quotes";

/**
 * The board above the pairs table: 24h activity, the leading pairs and the
 * quote mix. Every figure comes from the loaded markets and says so; nothing is
 * extrapolated to the whole network.
 */
export function MarketHighlights({
  rows,
  totalMarkets,
  volume,
  quoted,
  trades,
  loading,
}: {
  rows: readonly AssetMarket[];
  totalMarkets?: number;
  /** Sum of known XLM reference volumes (visual), or null. */
  volume: number | null;
  /** Pairs with a known XLM reference volume. */
  quoted: number;
  /** Exact sum of 24h trades, or null when any loaded pair lacks a count. */
  trades: string | null;
  loading: boolean;
}) {
  return (
    <div role="region" aria-label="Market highlights" className="shelf-grid">
      <div className="bento">
        <MarketActivityWidget index={0} rows={rows} totalMarkets={totalMarkets} volume={volume} quoted={quoted} trades={trades} loading={loading} />
        <MarketMoversWidget index={1} kind="gainers" rows={rows} loading={loading} />
        <MarketMoversWidget index={2} kind="losers" rows={rows} loading={loading} />
        <MarketMoversWidget index={3} kind="active" rows={rows} loading={loading} />
        <MarketQuotesWidget index={4} rows={rows} loading={loading} />
      </div>
    </div>
  );
}
