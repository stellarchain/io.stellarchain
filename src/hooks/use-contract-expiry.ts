"use client";

import { useCallback, useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import { contractCodePath, type ContractCodeMetadata, type ContractDetail, type ContractStorage } from "@/lib/contract-detail";
import { contractCodeLiveUntil, expiryTimeline } from "@/lib/contract-expiry";
import type { Collection } from "@/lib/explorer-discovery";

/** The most storage entries one page returns; a larger contract is read as a first page, and says so. */
export const EXPIRY_PAGE = 200;

/**
 * When a contract's instance, code and storage entries expire, against the
 * latest ledger. Reads the first page of storage entries by key and the
 * active executable's metadata. A built-in asset contract has no code entry.
 */
export function useContractExpiry(id: string, contract: ContractDetail | undefined) {
  const { ledgers } = useStellar();
  const head = ledgers[0]?.sequence;
  const entries = useExplorerRead<Collection<ContractStorage> & { total_count?: number; has_more?: boolean }>(`/contracts/${id}/data?limit=${EXPIRY_PAGE}&order=asc`, { refreshInterval: 120000 });
  const builtin = contract?.executable_type === "stellar_asset";
  const hash = contract?.wasm_hash;
  const codePath = !builtin && hash ? contractCodePath(id, "metadata") : null;
  // The endpoint follows the active code at this address. Fetch a fresh record
  // when the summary changes its hash, even if the previous payload is cached.
  const loadCode = useCallback(() => cachedRead<ContractCodeMetadata>(codePath!, true), [codePath]);
  const code = useExplorerQuery(codePath ? `${codePath}:${hash}` : null, loadCode, { refreshInterval: 0 });
  const rows = entries.data?._embedded.records;
  const instanceLiveUntil = contract?.live_until_ledger,
    codeLiveUntil = contract ? contractCodeLiveUntil(contract, code.data) : null;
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
    codeUnavailable: !builtin && !code.loading && codeLiveUntil === null,
  };
}
export type ContractExpiry = ReturnType<typeof useContractExpiry>;
