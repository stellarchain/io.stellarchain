"use client";

import { useSyncExternalStore } from "react";
import { directoryIndex, parseDirectorySnapshot, type DirectoryIndex } from "@/lib/directory";

export interface DirectoryState { index: DirectoryIndex | null; error: string | null }
const EMPTY: DirectoryState = { index: null, error: null };
const KEEP_MS = 30 * 60000, RETRY_MS = 60000;
let state = EMPTY, settledAt = 0, pending = false;
const listeners = new Set<() => void>();

// One read per page session feeds every address on the page; a failed read
// retries after a minute, a good one is kept for half an hour.
function load() {
  if (pending || Date.now() - settledAt < (state.index ? KEEP_MS : state.error ? RETRY_MS : 0)) return;
  pending = true;
  fetch("/api/directory", { headers: { accept: "application/json" } })
    .then(async response => {
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw Error((body as { detail?: string } | null)?.detail ?? `Address labels are unavailable (${response.status}).`);
      return directoryIndex(parseDirectorySnapshot(body));
    })
    .then(index => { state = { index, error: null }; }, (error: unknown) => {
      state = { index: state.index, error: error instanceof Error ? error.message : "Address labels are unavailable." };
    })
    .finally(() => { pending = false; settledAt = Date.now(); listeners.forEach(listener => listener()); });
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => { listeners.delete(listener); };
}

/** Reads the directory again after a failed read, without waiting out the retry minute. A good snapshot is kept. */
export function retryDirectory() {
  if (!state.error) return;
  settledAt = 0;
  load();
}

/** StellarChain Directory labels: an index once loaded, or the reason none is available. */
export function useDirectory(): DirectoryState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}
