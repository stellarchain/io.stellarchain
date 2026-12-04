"use client";

import { useCallback } from "react";
import { accountCreatedPath, decodeAccountCreated } from "@/lib/account-created";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";

export function useAccountCreated(
  accountId: string,
  options: { limit?: number; order?: "asc" | "desc"; cursor?: string | null } = {},
) {
  const limit = options.limit ?? 12;
  const order = options.order === "asc" ? "asc" : "desc";
  const cursor = options.cursor ?? null;
  const path = accountCreatedPath(accountId, { limit, order, cursor });
  const loader = useCallback(
    async (fresh: boolean) => decodeAccountCreated(await cachedRead<unknown>(path!, fresh)),
    [path],
  );
  return useExplorerQuery(path, loader, { refreshInterval: 0 });
}
