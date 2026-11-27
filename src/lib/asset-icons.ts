export interface AssetIconRecord {
  asset_code: string;
  asset_issuer: string;
  image?: string;
  logo_url?: string;
  logo?: { url?: string } | null;
}
export interface AssetIconCollection {
  _embedded: { records: AssetIconRecord[] };
}
// Native XLM has no issuer image in Orion. The official Stellar symbol is
// shipped as a crisp local SVG; public/assets/README.md records its provenance.
export const NATIVE_ASSET_ICON = "/assets/stellar-xlm.svg";
const isNative = (asset: string) => asset === "native" || asset === "XLM";

export function assetIconPath(asset: string): string | null {
  if (isNative(asset)) return null;
  const parts = asset.split(":");
  if (
    parts.length !== 2 ||
    !parts[0] ||
    parts[0].length > 12 ||
    !/^G[A-Z2-7]{55}$/.test(parts[1])
  )
    return null;
  return (
    "/assets?" +
    new URLSearchParams({
      asset_code: parts[0],
      asset_issuer: parts[1],
      limit: "1",
    })
  );
}

export function assetIconImage(
  asset: string,
  records: AssetIconRecord[],
): string | null {
  if (isNative(asset)) return NATIVE_ASSET_ICON;
  const record = records.find(
    (row) => row.asset_code + ":" + row.asset_issuer === asset,
  );
  if (!record) return null;
  for (const candidate of [record.logo?.url, record.logo_url, record.image]) {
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
  read: (path: string) => Promise<AssetIconCollection>,
) {
  const cache = new Map<string, Promise<string | null>>();
  const queue: (() => Promise<void>)[] = [];
  let active = 0;
  const pump = () => {
    while (active < 4 && queue.length) {
      const job = queue.shift()!;
      active++;
      void job().finally(() => {
        active--;
        pump();
      });
    }
  };
  return (asset: string): Promise<string | null> => {
    if (isNative(asset)) return Promise.resolve(NATIVE_ASSET_ICON);
    const path = assetIconPath(asset);
    if (!path) return Promise.resolve(null);
    const existing = cache.get(asset);
    if (existing) return existing;
    const promise = new Promise<string | null>((resolve) => {
      queue.push(async () => {
        try {
          resolve(
            assetIconImage(asset, (await read(path))._embedded?.records ?? []),
          );
        } catch {
          resolve(null);
        }
      });
    });
    cache.set(asset, promise);
    void promise.then(() => {
      if (cache.size > 512) cache.delete(cache.keys().next().value!);
    });
    pump();
    return promise;
  };
}
