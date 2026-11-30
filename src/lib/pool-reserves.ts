import { Asset, getLiquidityPoolId, LiquidityPoolFeeV18 } from "@stellar/stellar-sdk/base";
import { assetKey } from "./explorer-discovery";
import { isClassicLedgerAmount, isUnsignedStellarAmount } from "./stellar-amount";
import { parseIssuedAssetId } from "./stellar-model";

function exceedsClassicAmount(value: unknown) {
  return isUnsignedStellarAmount(value) && !isClassicLedgerAmount(value);
}

/** Admit sparse reserves, but reject impossible reserve amounts and any invalid reported LP supply. */
export function hasInvalidClassicPoolAmounts(value: object): boolean {
  const { reserves, total_shares } = value as { reserves?: unknown; total_shares?: unknown };
  return (total_shares != null && !isClassicLedgerAmount(total_shares)) ||
    (Array.isArray(reserves) && reserves.some(reserve => exceedsClassicAmount(reserve?.amount)));
}

function reserveAsset(value: unknown, allowNativeAlias: boolean): Asset | null {
  if (typeof value !== "string") return null;
  const id = allowNativeAlias ? assetKey(value) : value;
  if (id === "native") return Asset.native();
  const issued = parseIssuedAssetId(id);
  return issued ? new Asset(issued.code, issued.issuer) : null;
}

/** Read exact reserve identities independently of their amounts. */
function readClassicPoolReserveAssets(reserves: unknown, allowNativeAlias: boolean): [Asset, Asset] | null {
  if (!Array.isArray(reserves) || reserves.length !== 2) return null;
  const first = reserveAsset(reserves[0]?.asset, allowNativeAlias);
  const second = reserveAsset(reserves[1]?.asset, allowNativeAlias);
  return first && second && !first.equals(second) ? [first, second] : null;
}

/** Check reported immutable parameters and bind a complete pair to the pool ID. */
export function classifyClassicPoolReserves(id: string, value: unknown, allowNativeAlias = false) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "incomplete";
  const { reserves, fee_bp, type } = value as { reserves?: unknown; fee_bp?: unknown; type?: unknown };
  if ((fee_bp != null && fee_bp !== LiquidityPoolFeeV18) || (type != null && type !== "constant_product")) {
    return "contradictory";
  }
  const pair = readClassicPoolReserveAssets(reserves, allowNativeAlias);
  if (!pair) return "incomplete";
  const [first, second] = pair;
  const [assetA, assetB] = Asset.compare(first, second) < 0 ? pair : [second, first];
  const hash = getLiquidityPoolId("constant_product", { assetA, assetB, fee: LiquidityPoolFeeV18 });
  const derivedId = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
  return id === derivedId ? "matched" : "contradictory";
}
