"use client";

import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import type { ContractCodeRecord, ContractStorage } from "@/lib/contract-detail";
import { expiryTimeline } from "@/lib/contract-expiry";
import type { Collection } from "@/lib/explorer-discovery";

/** The most storage entries one page returns; a larger contract is read as a first page, and says so. */
export const EXPIRY_PAGE = 200;

/**
 * When a contract's instance, code and storage entries expire, against the
 * latest ledger. Reads the first page of storage entries by key and the code
 * record (the same path as the Code section, so the two share one response).
 * A built-in asset contract has no code entry of its own.
 */
export function useContractExpiry(id: string, contract: { live_until_ledger?: number; executable_type?: string; storage_entries_count?: number } | undefined) {
  const { ledgers } = useStellar();
  const head = ledgers[0]?.sequence;
  const entries = useExplorerRead<Collection<ContractStorage> & { total_count?: number; has_more?: boolean }>(`/contracts/${id}/data?limit=${EXPIRY_PAGE}&order=asc`, { refreshInterval: 120000 });
  const builtin = contract?.executable_type === "stellar_asset";
  const code = useExplorerRead<ContractCodeRecord>(builtin ? null : `/contracts/${id}/code?include_wasm=true`, { refreshInterval: 0 });
  const rows = entries.data?._embedded.records;
  const instanceLiveUntil = contract?.live_until_ledger,
    codeLiveUntil = code.data?.contract_id === id ? code.data.live_until_ledger : undefined;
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
    codeUnavailable: !builtin && !!code.error,
    builtin,
  };
}
export type ContractExpiry = ReturnType<typeof useContractExpiry>;
