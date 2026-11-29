import { decodeEntityId, parseIssuedAssetId } from "./stellar-model";

export const ASSET_SECTIONS = {
  overview: "Overview",
  pairs: "Markets",
  markets: "Price history",
  transfers: "Transfers",
  holders: "Holders",
  pools: "Liquidity pools",
} as const;

export type AssetView = keyof typeof ASSET_SECTIONS;

/** Overview lives at the asset root. */
export function isAssetSection(view: string): view is Exclude<AssetView, "overview"> {
  return view !== "overview" && Object.hasOwn(ASSET_SECTIONS, view);
}

type AssetRoute =
  | { kind: "detail"; id: string; legacyNativeAliasId?: string }
  | { kind: "issuer-search"; code: string };

/** Resolve a page segment without treating a symbol as an issued asset identity. */
export function resolveAssetRoute(segment: string): AssetRoute | null {
  const id = decodeEntityId(segment);
  if (id === null) return null;
  if (/^[a-z\d]{1,12}$/i.test(id)) {
    const alias = id.toLowerCase();
    if (alias === "xlm" || alias === "native") {
      // Only noncanonical XLM spellings used the old native overview controls.
      const legacyNativeAliasId = alias === "xlm" && id !== "XLM" ? id : undefined;
      return { kind: "detail", id: "XLM", ...(legacyNativeAliasId ? { legacyNativeAliasId } : {}) };
    }
    return { kind: "issuer-search", code: id };
  }

  return parseIssuedAssetId(id) ? { kind: "detail", id } : null;
}
