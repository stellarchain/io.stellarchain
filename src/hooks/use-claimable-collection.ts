"use client";

import { parseClaimableCollectionPage, validateClaimableCollectionContinuation, type ClaimableCollectionRow } from "@/lib/claimable-collection-read";
import { recordRequestCursor } from "@/lib/infinite-records";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { orionJson } from "@/lib/stellar";
import { cachedRead } from "./use-explorer-query";
import { useInfiniteExplorerRead } from "./use-infinite-explorer-read";

export function readClaimablePage<T>(path: string, fresh: boolean, decode: (value: unknown) => T): Promise<T> {
  // The window must admit continuations before any consumer could reuse them.
  return recordRequestCursor(path) !== null
    ? orionJson<unknown>(path).then(decode)
    : cachedRead(path, fresh, decode);
}

function readCollection(path: string, fresh = false) {
  const url = new URL(path, ORION_ORIGIN);
  return readClaimablePage(path, fresh, value => parseClaimableCollectionPage(value, url));
}

const identity = (row: unknown) => (row as ClaimableCollectionRow).id.toLowerCase();

export function useClaimableCollection(path: string | null) {
  return useInfiniteExplorerRead(path, {
    read: readCollection,
    validateNext: validateClaimableCollectionContinuation,
    recordKey: identity,
  });
}
