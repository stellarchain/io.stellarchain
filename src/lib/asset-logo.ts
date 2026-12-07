import { ORION_ORIGIN } from "./orion-origin.mjs";

/**
 * Orion keeps a copy of an asset's logo under the SHA-256 of its bytes. That
 * copy is the only logo the explorer shows, and it is served from the
 * explorer's own origin: an issuer's own image URL is never loaded.
 */
export const isAssetLogoHash = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

/** Where Orion keeps the copy. */
export const storedAssetLogoUrl = (hash: string) => `${ORION_ORIGIN}/assets/logos/${hash}`;

/** Where the explorer serves it. */
export const assetLogoPath = (hash: string) => `/api/asset-logos/${hash}`;
