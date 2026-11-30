"use client";

import { useCallback } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { assetTransferHistoryPath, assetTransferHistoryWindow, parseAssetTransferHistory } from "@/lib/asset-aggregates";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

export function useAssetTransferHistory(id: string | null) {
  const { now } = useStellar();
  const window = assetTransferHistoryWindow(now);
  const path = id && window ? assetTransferHistoryPath(id, window) : null;
  const from = window?.from, end = window?.end;
  const load = useCallback((fresh: boolean) => {
    if (!id || !path || !from || !end) throw Error("The completed UTC window is unavailable.");
    return cachedRead(path, fresh, value => parseAssetTransferHistory(value, id, { from, end }));
  }, [path, id, from, end]);
  const read = useExplorerQuery(path, load, { refreshInterval: 0 });
  return { read, path, window };
}
