import { assetKey } from "./explorer-discovery";
import { createQueuedReadCache } from "./read-queue";
import { issuedAssetLookupPath, parseIssuedAssetLookup } from "./stellar-model";

// Native XLM has no issuer image in Orion. The official Stellar symbol is
// shipped as a crisp local SVG; public/assets/README.md records its provenance.
export const NATIVE_ASSET_ICON = "/assets/stellar-xlm.svg";

export function assetIconImage(asset: string, body: unknown): string | null {
  const record = parseIssuedAssetLookup(body, asset);
  if (!record) return null;
  const logo = record.logo;
  const storedUrl = logo && typeof logo === "object" && "url" in logo ? logo.url : undefined;
  for (const candidate of [storedUrl, record.logo_url, record.image]) {
    if (typeof candidate !== "string") continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && !url.username && !url.password)
        return url.href;
    } catch {
      /* A missing or malformed asset logo keeps its fallback. */
    }
  }
  return null;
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
