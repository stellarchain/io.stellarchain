"use client";

import {
  issuedAssetCollectionIdentity,
  parseIssuedAssetCollectionPage,
  validateIssuedAssetCollectionContinuation,
} from "@/lib/issued-asset-collection-read";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { orionJson } from "@/lib/stellar";
import { cachedRead } from "./use-explorer-query";
import { useInfiniteExplorerRead } from "./use-infinite-explorer-read";

function readCollection(path: string, fresh = false) {
  const url = new URL(path, ORION_ORIGIN);
  const decode = (value: unknown) => parseIssuedAssetCollectionPage(value, url);
  // Continuation admission needs the reader's retained window.
  return url.searchParams.has("cursor")
    ? orionJson<unknown>(path).then(decode)
    : cachedRead(path, fresh, decode);
}

export function useIssuedAssetCollection(path: string | null, options?: { live?: false }) {
  return useInfiniteExplorerRead(path, {
    live: options?.live,
    read: readCollection,
    validateNext: validateIssuedAssetCollectionContinuation,
    recordKey: issuedAssetCollectionIdentity,
  });
}
