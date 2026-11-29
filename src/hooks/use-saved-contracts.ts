"use client";

import { useCallback, useMemo } from "react";
import type { DirectoryContract } from "@/lib/contract-directory";
import { contractSummaryPath, parseContractSummary } from "@/lib/contract-summary-read";
import type { HistoryReadControl } from "@/lib/history-control";
import type { SavedEntity } from "@/lib/investigations";
import { OrionHttpError } from "@/lib/orion-error";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { useHistoryLoader } from "./use-history-scope";

async function readSavedContracts(ids: string[], fresh: boolean, { beforePage, signal }: HistoryReadControl) {
  const rows: DirectoryContract[] = [];
  let missing = 0;
  for (let i = 0; i < ids.length; i += 4) {
    await beforePage?.();
    signal?.throwIfAborted();
    const results = await Promise.all(ids.slice(i, i + 4).map(async id => {
      try {
        return await cachedRead(contractSummaryPath(id)!, fresh, value => parseContractSummary(value, id, { allowIdAlias: true }));
      } catch (error) {
        // Register shared retry without waiting for unrelated in-flight reads.
        if (error instanceof OrionHttpError && error.status === 429) throw error;
        return null;
      }
    }));
    signal?.throwIfAborted();
    for (const row of results) {
      if (row) rows.push(row);
      else missing++;
    }
  }
  return { rows, missing };
}

export function useSavedContracts(entities: readonly SavedEntity[], enabled: boolean) {
  const savedIds = useMemo(() => entities
    .filter(({ ref }) => ref.kind === "contract" && contractSummaryPath(ref.id))
    .map(({ ref }) => ref.id), [entities]);
  const watched = useMemo(() => new Set(savedIds), [savedIds]);
  const selection = savedIds.join("|");
  const key = enabled ? "saved-contracts:" + selection : null;
  const read = useCallback(
    (control: HistoryReadControl, fresh: boolean) =>
      readSavedContracts(selection ? selection.split("|") : [], fresh, control),
    [selection],
  );
  const load = useHistoryLoader(key, read);
  const saved = useExplorerQuery(key, load, { refreshInterval: 0 });
  return { saved, savedIds, watched };
}
