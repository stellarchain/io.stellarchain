"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { publishExplorerEpoch } from "@/lib/network-epoch-client";
import { isExplorerEpoch, ORION_EPOCH_PATH } from "@/lib/network-epoch";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";

type Readiness = "checking" | "ready" | "unavailable" | "changed";
const MONITOR_INTERVAL = 15000;

export function useNetworkEpoch() {
  const [readiness, setReadiness] = useState<Readiness>(IS_MAINNET ? "ready" : "checking");
  const [revision, retryRead] = useReducer(value => value + 1, 0);
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (IS_MAINNET) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    const probe = async () => {
      if (controller.signal.aborted || pending || document.hidden) return;
      clearTimeout(timer);
      pending = true;
      try {
        const response = await fetch(ORION_EPOCH_PATH, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw Error("Retained history is unavailable.");
        const { epoch } = await response.json();
        if (!isExplorerEpoch(epoch)) throw Error("Invalid history identity.");
        if (controller.signal.aborted) return;
        if (opened.current && opened.current !== epoch) {
          publishExplorerEpoch(null);
          setReadiness("changed");
          window.location.reload();
          return;
        }
        opened.current = epoch;
        publishExplorerEpoch(epoch);
        setReadiness("ready");
      } catch {
        if (controller.signal.aborted) return;
        publishExplorerEpoch(null);
        setReadiness("unavailable");
      } finally {
        pending = false;
        if (!controller.signal.aborted && !document.hidden) timer = setTimeout(() => void probe(), MONITOR_INTERVAL);
      }
    };

    const visibility = () => { if (document.hidden) clearTimeout(timer); else void probe(); };
    const reconnect = () => { void probe(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", reconnect);
    window.addEventListener("pageshow", reconnect);
    void probe();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", reconnect);
    };
  }, [revision]);

  function retry() {
    setReadiness("checking");
    retryRead();
  }
  return { readiness, retry };
}
