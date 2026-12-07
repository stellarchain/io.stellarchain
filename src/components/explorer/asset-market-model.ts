import {
  assetDirectorySeries,
  chainAssetKey,
  directoryObservedSupply,
  NOTABLE_ASSETS,
  priceChange,
  type DirectoryPricePoint,
  type PriceDay,
} from "@/lib/explorer-discovery";
import { assetRecordLogo } from "@/lib/asset-icons";
import { assetIdentity, type AssetIdentity } from "@/lib/asset-identity";
import { formatUtcDay } from "@/lib/date-format";
import type { EstablishedEvidence, MarketAsset } from "@/lib/asset-ranking";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import type { IssuedAssetCollectionRow } from "@/lib/issued-asset-collection-read";

export interface MarketRow {
  id: string;
  code: string;
  name: string;
  issuer?: string;
  domain?: string;
  /** The logo Orion stored for the asset, as a path on this origin. */
  image?: string;
  trustlines: number | null;
  supply: string | null;
  pools: number | null;
  /** Daily reference prices for the period, oldest first, ending on `priceDay`. */
  series: DirectoryPricePoint[];
  /** The reference price on `priceDay`. */
  price: number | null;
  /** Change over the period: `priceDay` against the day `period` days before it. */
  change: number | null;
  /** Change over one day: `priceDay` against the day before it. */
  daily: number | null;
  /** The UTC day the price and both changes are measured at; null when no day was returned. */
  priceDay: PriceDayMark | null;
  identity: AssetIdentity;
  established?: EstablishedEvidence;
}
export interface PriceDayMark {
  date: string;
  /** True only when no completed day was returned and the day in progress stands in. */
  provisional: boolean;
}
/**
 * A row's prices over `period` days ending on the latest completed UTC day.
 * The day in progress is left out: it holds part of a day's trades, so a
 * change against it compares unequal periods, and it differs from row to row
 * with whichever asset has traded so far. It is used, and marked provisional,
 * only when it is all there is.
 */
function priceWindow(asset: string, days: PriceDay[], period: number) {
  const completed = days.filter((day) => day?.complete !== false);
  const series = assetDirectorySeries(asset, completed.length ? completed : days);
  const last = series.at(-1),
    price = last?.value ?? null;
  return {
    price,
    series: series.slice(-(period + 1)),
    change: priceChange(price, series.at(-1 - period)?.value ?? null),
    daily: priceChange(price, series.at(-2)?.value ?? null),
    priceDay: last ? { date: last.date, provisional: last.provisional } : null,
  };
}
/** Names the day prices are measured at, as "6 Dec"; an open day says it is provisional. */
export const priceDayLabel = (day: PriceDayMark | null) =>
  day ? formatUtcDay(day.date + "T00:00:00Z") + (day.provisional ? ", provisional" : "") : null;
export function directoryRows(
  records: readonly (MarketAsset | IssuedAssetCollectionRow)[],
  days: PriceDay[],
  period: number,
  validatedRanking = false,
): MarketRow[] {
  return records.map((asset) => {
    const id = chainAssetKey(asset);
    const count = asset.trusted_accounts ?? asset.accounts?.authorized ?? null;
    const established = IS_MAINNET && validatedRanking ? asset.established : undefined;
    const identity: AssetIdentity = established
      ? { status: "confirmed", reference: established.identity }
      : assetIdentity(id);
    const alias = IS_MAINNET ? NOTABLE_ASSETS.find(
      ([code, , issuer]) =>
        code === asset.asset_code && issuer === asset.asset_issuer,
    )?.[1] : undefined;
    return {
      id,
      code: asset.asset_code,
      name:
        identity.status === "confirmed"
          ? identity.reference!.name
          : identity.status === "different_issuer"
            ? asset.asset_code
            : typeof asset.name === "string" && asset.name && asset.name !== asset.asset_code
              ? asset.name
              : (alias ?? asset.asset_code),
      issuer: asset.asset_issuer,
      domain: typeof asset.home_domain === "string" ? asset.home_domain : undefined,
      image: assetRecordLogo(asset) ?? undefined,
      trustlines:
        count !== null && Number.isSafeInteger(count) && count >= 0
          ? count
          : null,
      supply: directoryObservedSupply(asset),
      pools:
        typeof asset.num_liquidity_pools === "number" && Number.isSafeInteger(asset.num_liquidity_pools) &&
        asset.num_liquidity_pools >= 0
          ? asset.num_liquidity_pools
          : null,
      ...priceWindow(id, days, period),
      identity,
      established,
    };
  });
}
export function nativeMarketRow(days: PriceDay[], period: number): MarketRow {
  return {
    id: "XLM",
    code: "XLM",
    name: "Stellar Lumens",
    trustlines: null,
    supply: null,
    pools: null,
    ...priceWindow("native", days, period),
    identity: { status: "native" },
  };
}
export function directoryPrice(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—";
  if (value > 0 && value < 0.00000001) return value.toExponential(4);
  return new Intl.NumberFormat(
    "en-US",
    value >= 1
      ? { minimumFractionDigits: 2, maximumFractionDigits: 4 }
      : { minimumSignificantDigits: 4, maximumSignificantDigits: 6 },
  ).format(value);
}
