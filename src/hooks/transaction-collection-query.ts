"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import type { Collection } from "@/lib/explorer-discovery";
import { recordIdentity, recordRequestCursor } from "@/lib/infinite-records";
import { orionJson } from "@/lib/stellar";
import type { Transaction } from "@/lib/stellar-model";
import {
  parseTransactionCollectionPage,
  validateTransactionCollectionContinuation,
  validateTransactionCollectionRefresh,
} from "@/lib/transaction-collection-read";
import { cachedRead } from "./use-explorer-query";
import { useInfiniteExplorerRead } from "./use-infinite-explorer-read";

type TransactionCollection = Collection<Transaction>;

export function readTransactionCollection(path: string, fresh = false, check?: (page: TransactionCollection) => void) {
  const decode = (value: unknown) => {
    const page = parseTransactionCollectionPage(value, path);
    check?.(page);
    return page;
  };
  // A global cursor page can need the browser's loaded window to rule out replay.
  if (path.startsWith("/transactions?") && recordRequestCursor(path) !== null) {
    return orionJson<unknown>(path).then(decode);
  }
  return cachedRead(path, fresh, decode);
}

function validateTransactionContinuation(previous: TransactionCollection, incoming: TransactionCollection) {
  validateTransactionCollectionContinuation(previous._embedded.records, incoming._embedded.records);
}

function transactionCollectionIdentity(value: unknown) {
  const hash = (value as { hash?: unknown } | null)?.hash;
  return typeof hash === "string" ? hash.toLowerCase() : recordIdentity(value);
}

export function useTransactionCollection(path: string) {
  const global = path.startsWith("/transactions?");
  const verified = global || path.startsWith("/ledgers/");
  const accepted = useRef<{ path: string; records: Transaction[] }>(null);
  const readGlobal = useCallback((requested: string, fresh?: boolean) =>
    readTransactionCollection(requested, fresh, page => {
      const prior = accepted.current;
      if (prior?.path === requested) validateTransactionCollectionRefresh(prior.records, page._embedded.records);
    }), []);
  const read = useInfiniteExplorerRead<TransactionCollection>(path, {
    stream: path.startsWith("/contracts/"), keepLiveTail: true,
    // A closed ledger's transactions never change: there is no newer page to look for.
    live: path.startsWith("/ledgers/") ? false : undefined,
    read: global ? readGlobal : verified ? readTransactionCollection : undefined,
    validateNext: verified ? validateTransactionContinuation : undefined,
    recordKey: verified ? transactionCollectionIdentity : undefined,
  });
  const records = read.data?._embedded.records;
  useLayoutEffect(() => {
    accepted.current = global && records ? { path, records } : null;
  }, [global, path, records]);
  return read;
}
