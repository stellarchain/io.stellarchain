"use client";

import { useCallback, useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import { contractCodePath, isContractSha256, type ContractDetail, type ContractStorage } from "@/lib/contract-detail";
import { contractCodeLiveUntil, expiryTimeline } from "@/lib/contract-expiry";
import type { Collection } from "@/lib/explorer-discovery";

/** The most storage entries one page returns; a larger contract is read as a first page, and says so. */
export const EXPIRY_PAGE = 200;
const STORAGE_REFRESH_INTERVAL = 120000;

/**
 * When a contract's instance, code and storage entries expire, against the
 * latest ledger. Reads the first page of storage entries by key and the
 * active executable's metadata. A built-in asset contract has no code entry.
 */
export function useContractExpiry(id: string, contract: ContractDetail | undefined) {
  const { ledgers } = useStellar();
  const head = ledgers[0]?.sequence;
  const entries = useExplorerRead<Collection<ContractStorage> & { total_count?: number; has_more?: boolean }>(`/contracts/${id}/data?limit=${EXPIRY_PAGE}&order=asc`, { refreshInterval: STORAGE_REFRESH_INTERVAL });
  const builtin = contract?.executable_type === "stellar_asset";
  const hash = contract?.wasm_hash;
  const codePath = !builtin && isContractSha256(hash) ? contractCodePath(id, "metadata") : null;
  // The endpoint follows the active hash, and its lifetime can change without a code upgrade.
  const loadCode = useCallback(() => cachedRead(codePath!, true, value => {
    const liveUntil = contractCodeLiveUntil({ contract_id: id, wasm_hash: hash }, value);
    if (liveUntil === null) throw Error("Code lifetime could not be verified.");
    return liveUntil;
  }), [codePath, id, hash]);
  const code = useExplorerQuery(codePath ? `${codePath}:${hash}` : null, loadCode, { refreshInterval: STORAGE_REFRESH_INTERVAL });
  const rows = entries.data?._embedded.records;
  const instanceLiveUntil = contract?.live_until_ledger,
    codeLiveUntil = code.data;
  const timeline = useMemo(() => expiryTimeline({ head, instanceLiveUntil, codeLiveUntil, entries: rows }), [head, instanceLiveUntil, codeLiveUntil, rows]);
  const loaded = rows?.length ?? 0;
  const reported = entries.data?.total_count ?? contract?.storage_entries_count;
  return {
    timeline,
    loading: entries.loading,
    error: entries.error,
    /** Entries on the page read, and how many the contract has when the source says. */
    loaded,
    total: typeof reported === "number" && reported >= loaded ? reported : null,
    partial: entries.data?.has_more === true || (typeof reported === "number" && reported > loaded),
    codeLoading: code.loading,
    codeUnavailable: !builtin && !code.loading && codeLiveUntil === undefined,
    codeStale: code.stale,
  };
}
export type ContractExpiry = ReturnType<typeof useContractExpiry>;
