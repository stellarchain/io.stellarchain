"use client";
import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

/** A new date starts at the head of a new snapshot. */
export const RESET_ACCOUNT_ACTIVITY_DATE = {
  op_day: null,
  op_hour: null,
  op_ledger: null,
  operations_cursor: null,
} as const;

export const RESET_ACCOUNT_ACTIVITY_FILTERS = {
  ...RESET_ACCOUNT_ACTIVITY_DATE,
  op_query: null,
  op_family: null,
  op_result: null,
  op_origin: null,
} as const;

/** Older links use an hour, whose UTC day scopes the upstream read. */
export function accountActivityDay(params: Pick<URLSearchParams, "get">) {
  return params.get("op_day") || params.get("op_hour")?.slice(0, 10) || "";
}

export function useAccountQuery() {
  const params = useSearchParams();
  const change = useCallback((changes: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    window.history.replaceState(
      null,
      "",
      url.pathname + (url.search ? url.search : ""),
    );
  }, []);
  return { params, change };
}
