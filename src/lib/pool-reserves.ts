import { assetKey } from "./explorer-discovery";
import { isCanonicalClassicAssetId } from "./stellar-model";

/** Verify the two asset identities independently of their reserve amounts. */
export function isClassicPoolReservePair(reserves: unknown, allowNativeAlias = false): boolean {
  if (!Array.isArray(reserves) || reserves.length !== 2) return false;
  const [base, counter] = reserves;
  if (typeof base?.asset !== "string" || typeof counter?.asset !== "string") return false;
  const baseAsset = allowNativeAlias ? assetKey(base.asset) : base.asset;
  const counterAsset = allowNativeAlias ? assetKey(counter.asset) : counter.asset;
  return baseAsset !== counterAsset
    && isCanonicalClassicAssetId(baseAsset) && isCanonicalClassicAssetId(counterAsset);
}
