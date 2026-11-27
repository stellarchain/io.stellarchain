import {
  assetDirectorySeries,
  chainAssetKey,
  directoryObservedSupply,
  NOTABLE_ASSETS,
  priceChange,
  type ChainAsset,
  type DirectoryPricePoint,
  type PriceDay,
} from "@/lib/explorer-discovery";
import { assetIdentity, type AssetIdentity } from "@/lib/asset-identity";
import type { EstablishedEvidence } from "@/lib/asset-ranking";

export interface MarketAsset extends ChainAsset {
  org_name?: string;
  trusted_accounts?: number;
  rank?: number;
  established?: EstablishedEvidence;
}
export interface AssetCatalog {
  _embedded: { records: MarketAsset[] };
  _links?: { next?: { href: string } };
  observed_assets?: number;
  coverage?: { complete?: boolean };
  as_of_time?: string | null;
  as_of_ledger?: number | null;
}
export interface MarketRow {
  id: string;
  code: string;
  name: string;
  issuer?: string;
  domain?: string;
  image?: string;
  trustlines: number | null;
  supply: string | null;
  pools: number | null;
  series: DirectoryPricePoint[];
  price: number | null;
  change: number | null;
  daily: number | null;
  identity: AssetIdentity;
  established?: EstablishedEvidence;
}
export function directoryRows(
  records: MarketAsset[],
  days: PriceDay[],
  period: number,
  validatedRanking = false,
): MarketRow[] {
  return records.map((asset) => {
    const id = chainAssetKey(asset),
      series = assetDirectorySeries(id, days);
    const latest = series.at(-1),
      price = latest?.value ?? null;
    const count = asset.trusted_accounts ?? asset.accounts?.authorized ?? null;
    const established = validatedRanking ? asset.established : undefined;
    const identity: AssetIdentity = established
      ? { status: "confirmed", reference: established.identity }
      : assetIdentity(id);
    const alias = NOTABLE_ASSETS.find(
      ([code, , issuer]) =>
        code === asset.asset_code && issuer === asset.asset_issuer,
    )?.[1];
    return {
      id,
      code: asset.asset_code,
      name:
        identity.status === "confirmed"
          ? identity.reference!.name
          : identity.status === "different_issuer"
            ? asset.asset_code
            : asset.name && asset.name !== asset.asset_code
              ? asset.name
              : (alias ?? asset.asset_code),
      issuer: asset.asset_issuer,
      domain: asset.home_domain,
      image: asset.image,
      trustlines:
        count !== null && Number.isSafeInteger(count) && count >= 0
          ? count
          : null,
      supply: directoryObservedSupply(asset),
      pools:
        Number.isSafeInteger(asset.num_liquidity_pools) &&
        asset.num_liquidity_pools >= 0
          ? asset.num_liquidity_pools
          : null,
      price,
      series: series.slice(-(period + 1)),
      change: priceChange(price, series.at(-1 - period)?.value ?? null),
      daily: priceChange(price, series.at(-2)?.value ?? null),
      identity,
      established,
    };
  });
}
export function nativeMarketRow(days: PriceDay[], period: number): MarketRow {
  const series = assetDirectorySeries("native", days),
    price = series.at(-1)?.value ?? null;
  return {
    id: "XLM",
    code: "XLM",
    name: "Stellar Lumens",
    trustlines: null,
    supply: null,
    pools: null,
    price,
    series: series.slice(-(period + 1)),
    change: priceChange(price, series.at(-1 - period)?.value ?? null),
    daily: priceChange(price, series.at(-2)?.value ?? null),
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
