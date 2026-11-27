"use client";

import { useCallback, useEffect, useRef } from "react";
import type { HistoryReadControl } from "@/lib/history-control";
import { useExplorerPaused } from "./explorer-pause-context";

/** Cancel this consumer's paging, while leaving cached/shared requests intact. */
export function useHistoryScope(key: string | null) {
  const requests = useRef(new Set<AbortController>());
  const waiting = useRef(new Set<() => void>());
  const paused = useExplorerPaused();
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
    waiting.current.forEach(resume => resume());
  }, [paused]);
  useEffect(() => {
    const active = requests.current;
    const visible = () => waiting.current.forEach(resume => resume());
    document.addEventListener("visibilitychange", visible);
    return () => {
      active.forEach(request => request.abort());
      active.clear();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [key]);
  return useCallback(async function scoped<T>(read: (control: HistoryReadControl) => Promise<T>) {
    if (!key) throw new DOMException("History is inactive.", "AbortError");
    const request = new AbortController();
    requests.current.add(request);
    let firstPage = true;
    const beforePage = async () => {
      request.signal.throwIfAborted();
      if (document.hidden || (!firstPage && pausedRef.current)) {
        await new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            waiting.current.delete(resume);
            request.signal.removeEventListener("abort", abort);
          };
          const abort = () => { cleanup(); reject(request.signal.reason); };
          const resume = () => {
            if (document.hidden || (!firstPage && pausedRef.current)) return;
            cleanup(); resolve();
          };
          waiting.current.add(resume);
          request.signal.addEventListener("abort", abort, { once: true });
          if (request.signal.aborted) abort();
          else resume();
        });
      }
      firstPage = false;
    };
    try { return await read({ signal: request.signal, beforePage }); }
    finally {
      request.abort();
      requests.current.delete(request);
    }
  }, [key]);
}

