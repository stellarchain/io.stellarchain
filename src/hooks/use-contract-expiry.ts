"use client";

import { useCallback, useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import { contractCodePath, isContractSha256, type ContractDetail, type ContractStorage } from "@/lib/contract-detail";
import { contractCodeLiveUntil, expiryTimeline, parseContractExpirySnapshot, storageEntryTotal } from "@/lib/contract-expiry";
import type { Collection } from "@/lib/explorer-discovery";
import { isLedgerSequence } from "@/lib/ledger-sequence";

/** The most storage entries one page returns; a larger contract is read as a first page, and says so. */
export const EXPIRY_PAGE = 200;
const STORAGE_REFRESH_INTERVAL = 120000;

/**
 * When a contract's instance, code and storage entries expire, against the
 * latest ledger. Reads the first page of storage entries by key and Orion's
 * expiry snapshot. Falls back to active executable metadata when needed.
 */
export function useContractExpiry(id: string, contract: ContractDetail | undefined) {
  const { ledgers } = useStellar();
  const head = ledgers[0]?.sequence;
  const entries = useExplorerRead<Collection<ContractStorage> & { total_count?: number; has_more?: boolean }>(`/contracts/${id}/data?limit=${EXPIRY_PAGE}&order=asc`, { refreshInterval: STORAGE_REFRESH_INTERVAL });
  const expiryPath = `/contracts/${id}/expiry`;
  const loadExpiry = useCallback((fresh: boolean) => cachedRead(expiryPath, fresh, value => {
    const observation = parseContractExpirySnapshot(value, id);
    if (observation === null) throw Error("Storage expiry could not be verified.");
    return observation;
  }), [expiryPath, id]);
  const expiry = useExplorerQuery(expiryPath, loadExpiry, { refreshInterval: STORAGE_REFRESH_INTERVAL });
  const builtin = contract?.executable_type === "stellar_asset";
  const hash = contract?.wasm_hash;
  const observedCode = expiry.data?.code;
  const observedCodeLiveUntil = observedCode && observedCode.wasmHash === hash ? observedCode.liveUntil : null;
  const metadataNeeded = !builtin && isContractSha256(hash) && observedCodeLiveUntil === null;
  const codePath = metadataNeeded && !expiry.loading ? contractCodePath(id, "metadata") : null;
  // The endpoint follows the active hash, and its lifetime can change without a code upgrade.
  const loadCode = useCallback(() => cachedRead(codePath!, true, value => {
    const liveUntil = contractCodeLiveUntil({ contract_id: id, wasm_hash: hash }, value);
    if (liveUntil === null) throw Error("Code lifetime could not be verified.");
    return liveUntil;
  }), [codePath, id, hash]);
  const code = useExplorerQuery(codePath ? `${codePath}:${hash}` : null, loadCode, { refreshInterval: STORAGE_REFRESH_INTERVAL });
  const rows = entries.data?._embedded.records;
  const summaryModified = contract?.last_modified_ledger;
  // A snapshot can be cached at a ledger before the instance was last modified.
  const observedInstance = expiry.data && (!isLedgerSequence(summaryModified) || expiry.data.asOfLedger >= summaryModified)
    ? expiry.data.instanceLiveUntil : null;
  const instanceLiveUntil = observedInstance ?? contract?.live_until_ledger,
    codeLiveUntil = observedCodeLiveUntil ?? code.data;
  const codeLoading = code.loading || (metadataNeeded && expiry.loading);
  const timeline = useMemo(() => expiryTimeline({ head, instanceLiveUntil, codeLiveUntil, entries: rows }), [head, instanceLiveUntil, codeLiveUntil, rows]);
  const loaded = rows?.length ?? 0;
  const total = storageEntryTotal({ page: entries.data?.total_count, summary: contract, loaded });
  return {
    timeline,
    loading: entries.loading,
    error: entries.error,
    /** The entry page was read at least once; false while it loads and after a first read fails. */
    read: rows !== undefined,
    /** Entries on the page read, and how many the contract has when the source says. */
    loaded,
    total,
    // Only a page that was read can be the first part of something.
    partial: rows !== undefined && (entries.data?.has_more === true || (total !== null && total > loaded)),
    codeLoading,
    codeUnavailable: !builtin && !codeLoading && codeLiveUntil === undefined,
    codeStale: observedCodeLiveUntil === null ? code.stale : expiry.stale,
    instanceStale: observedInstance !== null && expiry.stale,
    snapshot: expiry,
  };
}
export type ContractExpiry = ReturnType<typeof useContractExpiry>;
