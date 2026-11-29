"use client";
import { formatUtcDay } from "@/lib/date-format";
import { ArrowTrendingLines20Filled, ArrowSwap20Filled, CoinMultiple20Filled } from "@fluentui/react-icons";
import { AssetMoversWidget } from "@/widgets/stellar/asset-movers";
import { AssetNetworkStatWidget } from "@/widgets/stellar/asset-network-stat";
import { AssetStablecoinMixWidget, type StablecoinTransfers } from "@/widgets/stellar/asset-stablecoin-mix";
import { AssetWatchlistWidget } from "@/widgets/stellar/asset-watchlist";
import { AssetXlmPriceWidget } from "@/widgets/stellar/asset-xlm-price";
import { DeltaPill, integer } from "@/widgets/stellar/_assets-parts";
import { QueryError } from "./discovery-ui";
import type { MarketRow } from "./asset-market-model";

export interface AssetSnapshot {
  timestamp: string;
  as_of?: string;
  complete?: boolean;
  active?: string;
  trustline_growth?: string;
  stablecoin_transfers?: { asset: string; value: string }[];
}

/** A price change as a pill: green up, red down, a dash when it cannot be compared. `value` is a percentage. */
export function MarketChange({ value }: { value: number | null; compact?: boolean }) {
  return <DeltaPill value={value} />;
}

const count = (value?: string) => {
  const parsed = integer(value);
  return parsed !== null && parsed <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(parsed) : null;
};
/** All of a day's stablecoin transfer counts, or null when any of them cannot be read. */
function transfers(snapshot?: AssetSnapshot): StablecoinTransfers[] | null {
  const rows = (snapshot?.stablecoin_transfers ?? []).map((row) => ({ asset: row.asset, code: row.asset.split(":")[0], count: count(row.value) }));
  return rows.length && rows.every((row): row is StablecoinTransfers => row.count !== null && /^[A-Za-z0-9_]{1,12}$/.test(row.code)) ? rows : null;
}
const total = (rows: StablecoinTransfers[] | null) => (rows ? rows.reduce((sum, row) => sum + row.count, 0) : null);
const change = (now: number | null, before: number | null) => (now === null || before === null || before === 0 ? null : (now / before - 1) * 100);

/**
 * The asset directory's board: XLM's reference price, the network's daily asset
 * figures, the stablecoin mix, the movers among the loaded rows and the
 * visitor's watchlist. Daily figures are the latest completed UTC day, so they
 * compare like with like; the days before it draw each widget's line.
 */
export function AssetDirectoryBoard({
  native,
  period,
  onPeriod,
  snapshots,
  pricesLoading,
  snapshotLoading,
  error,
  retry,
  rows,
  rowsLoading,
  watched,
  watchedLogos,
}: {
  native: MarketRow;
  period: number;
  onPeriod: (period: 7 | 30) => void;
  /** Daily asset statistics, newest first. */
  snapshots: AssetSnapshot[];
  pricesLoading: boolean;
  snapshotLoading: boolean;
  error?: string;
  retry: () => void;
  /** The directory rows loaded for the current view. */
  rows: MarketRow[];
  rowsLoading: boolean;
  /** Watched asset identifiers: `XLM` or `CODE:ISSUER`. */
  watched: string[];
  watchedLogos?: ReadonlyMap<string, string | null> | null;
}) {
  const completed = snapshots.filter((snapshot) => snapshot.complete !== false);
  // The latest completed day; a day still in progress is used only when it is all there is.
  const day = completed[0] ?? snapshots[0];
  const prior = completed[0] ? completed[1] : undefined;
  const history = [...completed].reverse();
  const loading = snapshotLoading && !snapshots.length;
  const date = day ? `${formatUtcDay(day.timestamp)} · ${day.complete === false ? "provisional" : "UTC day"}` : "Completed UTC day";
  const mix = transfers(day);
  return (
    <>
      <QueryError error={error} retry={retry} />
      <div className="shelf-grid" role="region" aria-label="Asset network snapshot">
        <div className="bento">
          <AssetXlmPriceWidget index={0} native={native} period={period} onPeriod={onPeriod} loading={pricesLoading} />
          <AssetNetworkStatWidget
            index={1}
            title="Active assets"
            subtitle={date}
            icon={<CoinMultiple20Filled />}
            tint="var(--ios-green)"
            value={count(day?.active)}
            change={change(count(day?.active), count(prior?.active))}
            series={history.map((snapshot) => count(snapshot.active))}
            note="vs prior day"
            help="Assets with recorded activity in the UTC day."
            loading={loading}
          />
          <AssetNetworkStatWidget
            index={2}
            title="Trustline growth"
            subtitle={date}
            icon={<ArrowTrendingLines20Filled />}
            tint="var(--ios-purple)"
            value={count(day?.trustline_growth)}
            sign
            change={change(count(day?.trustline_growth), count(prior?.trustline_growth))}
            series={history.map((snapshot) => count(snapshot.trustline_growth))}
            note="vs prior day"
            help="Trustline growth reported for the UTC day. Trustlines count authorized lines, not unique people."
            loading={loading}
          />
          <AssetNetworkStatWidget
            index={3}
            title="Stablecoin transfers"
            subtitle={date}
            icon={<ArrowSwap20Filled />}
            tint="var(--ios-teal)"
            value={total(mix)}
            change={change(total(mix), total(transfers(prior)))}
            series={history.map((snapshot) => total(transfers(snapshot)))}
            note="vs prior day"
            help="Sum of per-asset transfer counts for the tracked stablecoins. This is not a count of unique transactions."
            loading={loading}
          />
          <AssetWatchlistWidget index={4} ids={watched} logos={watchedLogos} />
          <AssetStablecoinMixWidget index={5} transfers={mix} subtitle={date} loading={loading} />
          <AssetMoversWidget index={6} rows={rows} period={period} loading={rowsLoading} />
        </div>
      </div>
    </>
  );
}
