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
