import { classifySearch, decodeEntityId } from "./stellar-model";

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

  const asset = classifySearch(id);
  return asset?.kind === "asset" && asset.id === id ? { kind: "detail", id } : null;
}
