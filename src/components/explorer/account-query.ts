"use client";
import { useCallback } from "react";
import { useSearchParams } from "next/navigation";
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
