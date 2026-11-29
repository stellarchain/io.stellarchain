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

type QueryChanges = Record<string, string | null>;
function queryHref(pathname: string, params: URLSearchParams, changes: QueryChanges) {
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") params.delete(key);
    else params.set(key, value);
  }
  return pathname + (params.size ? "?" + params : "");
}

export function useAccountQuery() {
  const params = useSearchParams();
  const change = useCallback((changes: QueryChanges) => {
    const url = new URL(window.location.href);
    window.history.replaceState(null, "", queryHref(url.pathname, url.searchParams, changes));
  }, []);
  const href = useCallback((pathname: string, changes: QueryChanges) =>
    queryHref(pathname, new URLSearchParams(params), changes), [params]);
  return { params, change, href };
}
