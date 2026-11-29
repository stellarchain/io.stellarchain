"use client";

import { useSyncExternalStore } from "react";

const subscribe = (callback: () => void) => {
  document.addEventListener("visibilitychange", callback);
  return () => document.removeEventListener("visibilitychange", callback);
};
const getSnapshot = () => !document.hidden;
const getServerSnapshot = () => true;

/** Subscribe independently of the live network's high-volume updates. */
export function usePageVisible() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Wait for foreground work, releasing this consumer's listener on cancellation. */
export async function waitForPageVisible(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (getSnapshot()) return;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      unsubscribe();
      signal.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      cleanup();
      reject(signal.reason);
    };
    const check = () => {
      if (!getSnapshot()) return;
      cleanup();
      resolve();
    };
    const unsubscribe = subscribe(check);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    else check();
  });
}
