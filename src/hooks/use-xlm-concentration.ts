"use client";

import { useCallback } from "react";
import { decodeXlmConcentration, xlmConcentrationPath } from "@/lib/xlm-concentration";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

export function useXlmConcentration(months = 12) {
  const path = xlmConcentrationPath(months);
  const loader = useCallback(
    async (fresh: boolean) => decodeXlmConcentration(await cachedRead<unknown>(path, fresh)),
    [path],
  );
  return useExplorerQuery(path, loader, { refreshInterval: 0 });
}
