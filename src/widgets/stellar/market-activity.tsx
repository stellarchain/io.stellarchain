"use client";

import { DataBarVertical20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useCexLatest } from "@/hooks/use-cex-prices";
import { marketReferenceVolume, type AssetMarket } from "@/lib/asset-markets";
import { marketHref } from "@/lib/market-identity";
import { assetCode } from "@/lib/explorer-discovery";
import { staleReferenceNote } from "@/lib/cex-reference";
import { marketUtc } from "@/lib/market-detail";
import { compact, number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ShareRow, Tile } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

/**
 * Stellar · large. Rolling 24h XLM volume across the loaded pairs,
 * the pairs that carry most of it as share bars, and trades, indexed
 * pairs and the XLM/USD reference. Nothing is extrapolated to the network.
 */
export function MarketActivityWidget({
  index,
  rows,
  totalMarkets,
  volume,
  quoted,
  trades,
  loading,
}: {
  index?: number;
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
  const cex = useCexLatest();
  const usd = cex.data?.quote.usd;
  // A stale quote's 24h move is as old as the quote: the tile says "stale" in its place.
  const stale = staleReferenceNote(usd, cex.quoteStale, true);
  const moved = stale ? null : (usd?.percent_change_24h ?? null);
  const leaders = rows
    .map((row) => ({ row, volume: marketReferenceVolume(row) }))
    .filter((item): item is { row: AssetMarket; volume: number } => item.volume !== null && item.volume > 0)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 4);
  return (
    <Widget size="large" index={index} animateEntrance={false}>
      <div role="group" aria-label="Market activity" className="flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={<DataBarVertical20Filled />} tint="var(--ios-blue)" title="Market activity" subtitle="Rolling 24 hours · loaded pairs" />
        <div className="mt-3 flex h-11 shrink-0 items-end gap-1.5 pb-1">
          {loading ? (
            <Placeholder className="h-[34px] w-32" />
          ) : (
            <span className={`${HERO} text-[34px] tabular`}>{volume === null ? "—" : compact(volume)}</span>
          )}
          <span className={`${UNIT} pb-0.5`}>XLM volume</span>
        </div>
        <p className={`${META} mt-1`}>{loading ? "Loading pairs…" : `${number(quoted)} of ${number(rows.length)} pairs have an XLM volume`}</p>

        {loading ? (
          <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
        ) : leaders.length && volume ? (
          <ol aria-label="Largest loaded pairs by XLM volume" className="mt-3 flex min-h-0 flex-1 flex-col justify-center gap-2.5 overflow-hidden">
            {leaders.map(({ row, volume: pairVolume }, order) => (
              <ShareRow
                key={row.id}
                order={order}
                index={index}
                animated={false}
                tint="var(--ios-blue)"
                share={(pairVolume / volume) * 100}
                value={`≈ ${compact(pairVolume)}`}
                name={
                  <Link href={marketHref(row.base_asset, row.counter_asset)} prefetch={false} title={`${row.base_asset} / ${row.counter_asset}`} className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                    {assetCode(row.base_asset)}
                    <span className="font-normal text-tertiary"> / {assetCode(row.counter_asset)}</span>
                  </Link>
                }
              />
            ))}
          </ol>
        ) : (
          <p className="my-auto text-[12px] leading-[18px] text-tertiary">No loaded pair reports an XLM volume.</p>
        )}

        <dl className="@container mt-3 grid grid-cols-3 gap-2">
          <Tile label="Trades" title={trades ?? "Unavailable while a loaded pair has no trade count"}>
            {trades === null ? "—" : compact(Number(trades))}
          </Tile>
          <Tile label="Indexed pairs">{totalMarkets === undefined ? "—" : number(totalMarkets)}</Tile>
          <Tile
            label={
              <span className="flex items-center justify-between gap-1">
                {/* Where the tile is too narrow for both, the staleness replaces the pair name: the dollar figure still says what it is. */}
                <span className={stale ? "hidden shrink-0 @min-[350px]:inline" : "shrink-0"}>XLM/USD</span>
                {stale && (
                  <span className="min-w-0 truncate text-secondary">
                    <span className="@min-[350px]:hidden">Stale reference</span>
                    <span className="hidden @min-[350px]:inline">{stale}</span>
                  </span>
                )}
                {moved !== null && (
                  <span className="flex shrink-0 items-center gap-0.5 text-secondary">
                    {moved !== 0 && <span aria-hidden="true" className={`size-0 border-x-[3px] border-x-transparent ${moved > 0 ? "border-b-[5px] border-b-ios-green" : "border-t-[5px] border-t-ios-red"}`} />}
                    {/* The figure needs room the phone's tile does not have; the arrow still says which way. */}
                    <span className="hidden @min-[350px]:inline">{`${moved > 0 ? "+" : ""}${moved.toFixed(2)}%`}</span>
                  </span>
                )}
              </span>
            }
            title={usd ? `Orion CEX XLM/USD · ${marketUtc(usd.last_updated_at)}${cex.quoteStale ? " · stale" : ""}` : "No current XLM/USD quote"}
          >
            <span className="truncate">{usd ? `$${usd.price.toFixed(4)}` : "—"}</span>
          </Tile>
        </dl>
      </div>
    </Widget>
  );
}
