import { assetXdr } from "./asset-xdr";
import { assetKey } from "./explorer-discovery";
import { sha256 } from "./sha256";
import { isClassicLedgerAmount, isUnsignedStellarAmount } from "./stellar-amount";
import { parseIssuedAssetId } from "./stellar-model";

/** The one fee a classic pool can have, in basis points. */
const POOL_FEE_BP = 30;

function exceedsClassicAmount(value: unknown) {
  return isUnsignedStellarAmount(value) && !isClassicLedgerAmount(value);
}

/** Admit sparse reserves, but reject impossible reserve amounts and any invalid reported LP supply. */
export function hasInvalidClassicPoolAmounts(value: object): boolean {
  const { reserves, total_shares } = value as { reserves?: unknown; total_shares?: unknown };
  return (total_shares != null && !isClassicLedgerAmount(total_shares)) ||
    (Array.isArray(reserves) && reserves.some(reserve => exceedsClassicAmount(reserve?.amount)));
}

function reserveAsset(value: unknown, allowNativeAlias: boolean): Uint8Array | null {
  if (typeof value !== "string") return null;
  const id = allowNativeAlias ? assetKey(value) : value;
  if (id === "native") return assetXdr("native");
  const issued = parseIssuedAssetId(id);
  return issued && assetXdr(issued);
}

/** The ledger's order of assets is the order of their bytes: kind, then code, then issuer. */
function compareBytes(first: Uint8Array, second: Uint8Array) {
  const shared = Math.min(first.length, second.length);
  for (let index = 0; index < shared; index++) {
    if (first[index] !== second[index]) return first[index] - second[index];
  }
  return first.length - second.length;
}

/** Read exact reserve identities independently of their amounts. */
function readClassicPoolReserveAssets(reserves: unknown, allowNativeAlias: boolean): [Uint8Array, Uint8Array] | null {
  if (!Array.isArray(reserves) || reserves.length !== 2) return null;
  const first = reserveAsset(reserves[0]?.asset, allowNativeAlias);
  const second = reserveAsset(reserves[1]?.asset, allowNativeAlias);
  return first && second && compareBytes(first, second) !== 0 ? [first, second] : null;
}

/** Check reported immutable parameters and bind a complete pair to the pool ID. */
export function classifyClassicPoolReserves(id: string, value: unknown, allowNativeAlias = false) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "incomplete";
  const { reserves, fee_bp, type } = value as { reserves?: unknown; fee_bp?: unknown; type?: unknown };
  if ((fee_bp != null && fee_bp !== POOL_FEE_BP) || (type != null && type !== "constant_product")) {
    return "contradictory";
  }
  const pair = readClassicPoolReserveAssets(reserves, allowNativeAlias);
  if (!pair) return "incomplete";
  const [assetA, assetB] = compareBytes(pair[0], pair[1]) < 0 ? pair : [pair[1], pair[0]];
  // A pool's id is the hash of its parameters: the constant-product kind, both assets in order, the fee.
  const parameters = new Uint8Array(4 + assetA.length + assetB.length + 4);
  parameters.set(assetA, 4);
  parameters.set(assetB, 4 + assetA.length);
  parameters[parameters.length - 1] = POOL_FEE_BP;
  const derivedId = Array.from(sha256(parameters), byte => byte.toString(16).padStart(2, "0")).join("");
  return id === derivedId ? "matched" : "contradictory";
}
