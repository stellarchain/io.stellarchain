"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { recordIdentity, recordRequestCursor } from "@/lib/infinite-records";
import {
  OPERATION_RECORDS_PAGE_SIZE, operationRecordLedger, operationRecordOrder, parseOperationRecordPage,
  validateOperationRecordContinuation, validateOperationRecordRefresh, type OperationRecordPage,
} from "@/lib/operation-records-read";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { orionJson } from "@/lib/stellar";
import { useExplorerPaused } from "./explorer-pause-context";
import { cachedRead } from "./use-explorer-query";
import { useInfiniteExplorerRead } from "./use-infinite-explorer-read";
import { usePageVisible } from "./use-page-visible";

const recordKey = (row: unknown) => operationRecordOrder(row) ?? recordIdentity(row);

export function useOperationRecords(path: string | null, latestLedger?: number) {
  const held = useRef<{ path: string | null; data?: OperationRecordPage }>(null);
  const readPage = useCallback((requested: string, fresh?: boolean) => {
    const url = new URL(requested, ORION_ORIGIN);
    const decode = (raw: unknown) => {
      const page = parseOperationRecordPage(raw, url);
      const previous = held.current;
      if (previous?.path === requested && previous.data) validateOperationRecordRefresh(previous.data, page);
      return page;
    };
    // A cursor page may also need the browser's retained window as evidence.
    return recordRequestCursor(requested) ? orionJson<unknown>(requested).then(decode) : cachedRead(requested, fresh, decode);
  }, []);
  const read = useInfiniteExplorerRead(path, {
    read: readPage,
    validateNext: validateOperationRecordContinuation,
    orderingValue: operationRecordOrder,
    recordKey,
    keepLiveTail: true,
    holdLoadedWindow: true,
  });
  const paused = useExplorerPaused();
  const visible = usePageVisible();
  const previousRequest = useRef<number>(0);
  const { data, loadingMore, refreshing, refresh, error, loadError } = read;
  useLayoutEffect(() => {
    held.current = { path, data };
  }, [path, data]);
  const rows = data?._embedded.records;
  const displayed = operationRecordLedger(rows?.[0]);
  const firstPage = rows !== undefined && rows.length <= OPERATION_RECORDS_PAGE_SIZE && read.continuationPageCount === 0;
  useEffect(() => {
    if (paused || !visible || !firstPage || loadingMore || refreshing || error || loadError ||
        displayed === undefined || latestLedger === undefined || Math.max(displayed, previousRequest.current) >= latestLedger) return;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      previousRequest.current = latestLedger;
      refresh();
    }, 1500);
    return () => clearTimeout(timer);
  }, [paused, visible, firstPage, loadingMore, refreshing, error, loadError, displayed, latestLedger, refresh]);
  return read;
}
