"use client";

import { ArrowTrending20Filled, ArrowTrendingDown20Filled, Pulse20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import type { ReactNode } from "react";
import { PairIcons } from "@/components/explorer/market-ui";
import { formatMarketDecimal, marketMovers, type AssetMarket, type MarketMoverKind } from "@/lib/asset-markets";
import { marketHref } from "@/lib/market-identity";
import { assetCode } from "@/lib/explorer-discovery";
import { marketDisplayChange, marketDisplayDecimal } from "@/lib/market-detail";
import { compact, number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { ChangeTag } from "./_markets-parts";
import { Placeholder } from "./_parts";

const BOARDS: Record<MarketMoverKind, { title: string; icon: ReactNode; tint: string; measure: string; empty: string }> = {
  gainers: { title: "Top gainers", icon: <ArrowTrending20Filled />, tint: "var(--ios-green)", measure: "24h price change", empty: "No loaded pair rose in the last 24 hours." },
  losers: { title: "Top losers", icon: <ArrowTrendingDown20Filled />, tint: "var(--ios-red)", measure: "24h price change", empty: "No loaded pair fell in the last 24 hours." },
  active: { title: "Most traded", icon: <Pulse20Filled />, tint: "var(--ios-orange)", measure: "24h trades", empty: "No trades were reported for the loaded pairs." },
};

/** Stellar · medium. The three leading loaded pairs by 24h change or trades, as watchlist rows: icon pair, pair, price or trade count, and a change pill. */
export function MarketMoversWidget({ index, kind, rows, loading }: { index?: number; kind: MarketMoverKind; rows: readonly AssetMarket[]; loading: boolean }) {
  const board = BOARDS[kind];
  const leaders = marketMovers(rows, kind, 3);
  return (
    <Widget size="medium" index={index} animateEntrance={false}>
      <div role="group" aria-label={board.title} className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={board.icon} tint={board.tint} title={board.title} subtitle={loading ? board.measure : `${board.measure} · ${number(rows.length)} loaded pairs`} />
        {loading ? (
          <div role="status" aria-label={`Loading ${board.title.toLowerCase()}`} className="mt-auto flex flex-col gap-2">
            {[0, 1, 2].map((row) => (
              <Placeholder key={row} className="h-7 w-full" />
            ))}
          </div>
        ) : leaders.length ? (
          <ol className="mt-auto flex flex-col">
            {leaders.map((row, i) => (
              <li key={row.id} className={cn("flex h-[38px] min-w-0 items-center gap-2", i > 0 && "border-t-[0.5px] border-split")}>
                <PairIcons base={row.base_asset} counter={row.counter_asset} small />
                <Link
                  href={marketHref(row.base_asset, row.counter_asset)}
                  prefetch={false}
                  title={`${row.base_asset} / ${row.counter_asset}`}
                  className="min-w-0 flex-1 truncate rounded-sm text-[13px] leading-6 font-semibold text-heading outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue"
                >
                  {assetCode(row.base_asset)} <span className="font-normal text-tertiary">/</span> {assetCode(row.counter_asset)}
                </Link>
                {kind === "active" ? (
                  <span className="shrink-0 text-[12px] font-medium text-secondary tabular" title={`${number(row.trades_24h ?? 0)} trades`}>
                    {compact(row.trades_24h ?? 0)}
                  </span>
                ) : (
                  <span
                    className="hidden shrink-0 font-mono text-[11px] text-tertiary tabular min-[420px]:inline"
                    title={`${formatMarketDecimal(row.price)} ${assetCode(row.counter_asset)} per ${assetCode(row.base_asset)}`}
                  >
                    {marketDisplayDecimal(row.price, 9)}
                  </span>
                )}
                <ChangeTag value={row.price_change_24h_pct} text={marketDisplayChange(row.price_change_24h_pct)} animated={false} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="my-auto text-[12px] leading-[18px] text-tertiary">{board.empty}</p>
        )}
      </div>
    </Widget>
  );
}
