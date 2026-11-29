"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import {
  ledgerCollectionRequest, parseLedgerCollectionPage, validateLedgerCollectionContinuation,
  validateLedgerCollectionRefresh, type LedgerCollectionPage,
} from "@/lib/ledger-collection-read";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { orionJson } from "@/lib/stellar";
import { cachedRead } from "./use-explorer-query";
import { useInfiniteExplorerRead } from "./use-infinite-explorer-read";

const ledgerOrder = (row: unknown) => String((row as { sequence: number }).sequence);

export function useLedgerCollection(path: string | null) {
  const held = useRef<{ path: string | null; data?: LedgerCollectionPage }>(null);
  const readPage = useCallback((requested: string, fresh?: boolean) => {
    const url = new URL(requested, ORION_ORIGIN);
    const decode = (raw: unknown) => {
      const page = parseLedgerCollectionPage(raw, url);
      const previous = held.current;
      if (previous?.path === requested && previous.data) validateLedgerCollectionRefresh(previous.data, page);
      return page;
    };
    // Admission can depend on the current window, so a cursor page gets no shared lease.
    return ledgerCollectionRequest(url)?.cursor != null
      ? orionJson<unknown>(requested).then(decode)
      : cachedRead(requested, fresh, decode);
  }, []);
  const read = useInfiniteExplorerRead(path, {
    read: readPage,
    validateNext: validateLedgerCollectionContinuation,
    orderingValue: ledgerOrder,
    recordKey: ledgerOrder,
    keepLiveTail: true,
  });
  useLayoutEffect(() => {
    held.current = { path, data: read.data };
  }, [path, read.data]);
  return read;
}
