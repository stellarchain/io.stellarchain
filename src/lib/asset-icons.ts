import { assetLogoPath, isAssetLogoHash, storedAssetLogoUrl } from "./asset-logo";
import { assetKey } from "./explorer-discovery";
import { createQueuedReadCache } from "./read-queue";
import { issuedAssetLookupPath, parseIssuedAssetLookup } from "./stellar-model";

// Native XLM has no issuer image in Orion. The official Stellar symbol is
// shipped as a crisp local SVG; public/assets/README.md records its provenance.
export const NATIVE_ASSET_ICON = "/assets/stellar-xlm.svg";

/**
 * The logo of an already admitted asset record, as a path on this origin, when
 * Orion stored a copy of it. The issuer's own `logo_url` or `image` is not
 * used: showing an asset must not contact a host its issuer chose.
 */
export function assetRecordLogo(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const logo = (value as Record<string, unknown>).logo;
  if (!logo || typeof logo !== "object" || Array.isArray(logo)) return null;
  const { sha256, url } = logo as Record<string, unknown>;
  return isAssetLogoHash(sha256) && url === storedAssetLogoUrl(sha256) ? assetLogoPath(sha256) : null;
}

export function assetIconImage(asset: string, body: unknown): string | null {
  return assetRecordLogo(parseIssuedAssetLookup(body, asset));
}

export function createAssetIconLoader(
  read: (path: string, decode: (body: unknown) => string | null) => Promise<string | null>,
) {
  const readIcon = createQueuedReadCache<string | null>(Infinity, 512);
  return (asset: string) => {
    const path = issuedAssetLookupPath(asset);
    if (!path) {
      const url = assetKey(asset) === "native" ? NATIVE_ASSET_ICON : null;
      return { read: Promise.resolve(url), release() {} };
    }
    return readIcon(path, () => read(path, (body) => assetIconImage(asset, body)));
  };
}
