"use client";

import { useCallback, useMemo, useRef } from "react";
import { contractId, type DirectoryContract } from "@/lib/contract-directory";
import type { HistoryReadControl } from "@/lib/history-control";
import type { SavedEntity } from "@/lib/investigations";
import { OrionHttpError } from "@/lib/orion-error";
import { cachedRead, useExplorerQuery } from "./use-explorer-query";
import { useHistoryScope } from "./use-history-scope";

function savedContract(value: unknown, id: string): DirectoryContract {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const row = value as Partial<DirectoryContract>;
    if (contractId(row) === id && (row.id == null || row.id === id)) {
      return { ...row, contract_id: id };
    }
  }
  throw new Error("Contract identity does not match the requested address.");
}

async function readSavedContracts(ids: string[], fresh: boolean, { beforePage, signal }: HistoryReadControl) {
  const rows: DirectoryContract[] = [];
  let missing = 0;
  for (let i = 0; i < ids.length; i += 4) {
    await beforePage?.();
    signal?.throwIfAborted();
    const results = await Promise.all(ids.slice(i, i + 4).map(async id => {
      try {
        return await cachedRead("/contracts/" + id, fresh, value => savedContract(value, id));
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
    .filter(({ ref }) => ref.kind === "contract" && contractId({ contract_id: ref.id }))
    .map(({ ref }) => ref.id), [entities]);
  const watched = useMemo(() => new Set(savedIds), [savedIds]);
  const selection = savedIds.join("|");
  const key = enabled ? "saved-contracts:" + selection : null;
  const scoped = useHistoryScope(key);
  const pending = useRef<{
    key: string | null;
    signal?: AbortSignal;
    promise: ReturnType<typeof readSavedContracts>;
  }>(undefined);
  const load = useCallback((fresh: boolean) => {
    const current = pending.current;
    if (current?.key === key && !current.signal?.aborted) return current.promise;
    return scoped(control => {
      const promise = readSavedContracts(selection ? selection.split("|") : [], fresh, control);
      const attempt = { key, signal: control.signal, promise };
      pending.current = attempt;
      return promise.finally(() => {
        if (pending.current === attempt) pending.current = undefined;
      });
    });
  }, [key, scoped, selection]);
  const saved = useExplorerQuery(key, load, { refreshInterval: 0 });
  return { saved, savedIds, watched };
}
