import {
  assetDirectorySeries,
  directoryObservedSupply,
  sumAssetUnits,
  type ChainAsset,
  type PriceDay,
  type DirectoryPricePoint,
} from "./explorer-discovery";
import { dayOffset } from "./analytics-model";
import { UNSIGNED_STELLAR_AMOUNT } from "./stellar-amount";

export function assetPriceWindow(
  asset: string,
  days: PriceDay[],
  count: number,
): DirectoryPricePoint[] {
  const points = assetDirectorySeries(asset, days);
  const last = points.at(-1)?.date;
  if (!last) return [];
  const from = dayOffset(last, 1 - count);
  return points.filter((point) => point.date >= from);
}

export function exactAssetAmount(value: string | null | undefined): string {
  if (value == null || !/^\d+(\.\d+)?$/.test(value)) return "—";
  const [whole, fraction] = value.split(".");
  return (
    BigInt(whole).toLocaleString("en-US") +
    (fraction === undefined ? "" : "." + fraction)
  );
}

export function assetDistribution(
  asset: ChainAsset,
): { label: string; value: string | null; share: number | null }[] {
  const supply = directoryObservedSupply(asset);
  const valid = (value: unknown): value is string =>
    typeof value === "string" && UNSIGNED_STELLAR_AMOUNT.test(value);
  const balances = [
    asset.balances?.authorized,
    asset.balances?.unauthorized,
    asset.balances?.authorized_to_maintain_liabilities,
  ];
  const rows: [string, string | null][] = [
    ["Accounts", balances.every(valid) ? sumAssetUnits(balances) : null],
    [
      "Smart contracts",
      valid(asset.contracts_amount) ? asset.contracts_amount : null,
    ],
    [
      "Liquidity pools",
      valid(asset.liquidity_pools_amount) ? asset.liquidity_pools_amount : null,
    ],
    [
      "Claimable balances",
      valid(asset.claimable_balances_amount)
        ? asset.claimable_balances_amount
        : null,
    ],
  ];
  return rows.map(([label, value]) => ({
    label,
    value,
    share:
      supply !== null && Number(supply) > 0 && value !== null
        ? (Number(value) / Number(supply)) * 100
        : null,
  }));
}
