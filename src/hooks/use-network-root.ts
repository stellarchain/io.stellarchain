"use client";

import { useMemo } from "react";
import { readNetworkRoot } from "@/lib/network-facts";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

// The root document sits at the API's own path, so the read has no sub-path.
const load = (fresh: boolean) => cachedRead<unknown>("", fresh);

/**
 * The API's root document: protocol in force, node software, passphrase and
 * the history served. Every caller shares one read, refreshed every five
 * minutes; these facts change only with an upgrade.
 */
export function useNetworkRoot() {
  const read = useExplorerQuery("network:root", load, { refreshInterval: 300_000 });
  const root = useMemo(() => (read.data === undefined ? null : readNetworkRoot(read.data)), [read.data]);
  return { root, loading: read.loading, error: read.error ?? null, retry: read.retry };
}
