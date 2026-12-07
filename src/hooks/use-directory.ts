"use client";

import { useSyncExternalStore } from "react";
import { DIRECTORY_CHECKED_AT_HEADER, DIRECTORY_SCOPE_ERROR, checkedSnapshot, directoryIndex, parseDirectorySnapshot, type DirectoryIndex } from "@/lib/directory";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";

export interface DirectoryState { index: DirectoryIndex | null; error: string | null; refreshing: boolean }
const EMPTY: DirectoryState = { index: null, error: IS_MAINNET ? null : DIRECTORY_SCOPE_ERROR, refreshing: false };
const KEEP_MS = 30 * 60000, RETRY_MS = 60000;
let state = EMPTY, settledAt = 0, recoveryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const recovering = () => !!state.error || state.index?.stale === true;

function publish(next: DirectoryState) {
  state = next;
  listeners.forEach(listener => listener());
}

function clearRecovery() {
  clearTimeout(recoveryTimer);
  recoveryTimer = undefined;
}

function scheduleRecovery() {
  clearRecovery();
  if (!listeners.size || document.hidden || !recovering() || state.refreshing) return;
  recoveryTimer = setTimeout(visibilityChanged, Math.max(0, settledAt + RETRY_MS - Date.now()));
}

function settle(index: DirectoryIndex | null, error: string | null) {
  settledAt = Date.now();
  publish({ index, error, refreshing: false });
  scheduleRecovery();
}

// One shared read feeds every address. Keep a fresh index for half an hour;
// a visible tab with subscribers retries stale or failed reads after a minute.
function load(force = false) {
  if (!listeners.size || document.hidden || state.refreshing) return;
  const retrying = recovering();
  const lease = retrying ? RETRY_MS : state.index ? KEEP_MS : 0;
  if (!force && Date.now() - settledAt < lease) return;
  clearRecovery();
  publish({ ...state, refreshing: true });
  // After a failure nothing stored is trusted. A stale index asks again, and may be told its lists are still the published ones.
  const cache = state.error ? "no-store" : retrying ? "no-cache" : "default";
  fetch("/api/directory", { headers: { accept: "application/json" }, cache })
    .then(async response => {
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw Error((body as { detail?: string } | null)?.detail ?? `Address labels are unavailable (${response.status}).`);
      return directoryIndex(parseDirectorySnapshot(checkedSnapshot(body, response.headers.get(DIRECTORY_CHECKED_AT_HEADER))));
    })
    .then(index => settle(index, null), (error: unknown) => {
      const index = state.index && { ...state.index, stale: true };
      settle(index, error instanceof Error ? error.message : "Address labels are unavailable.");
    });
}

function visibilityChanged() {
  if (!document.hidden) load();
  scheduleRecovery();
}
function subscribe(listener: () => void) {
  if (!IS_MAINNET) return () => {};
  if (!listeners.size) document.addEventListener("visibilitychange", visibilityChanged);
  listeners.add(listener);
  visibilityChanged();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    document.removeEventListener("visibilitychange", visibilityChanged);
    clearRecovery();
  };
}

/** Retry a stale or failed snapshot immediately, without discarding verified records. */
export function retryDirectory() {
  if (IS_MAINNET && recovering()) load(true);
}

/** StellarChain Directory labels: an index once loaded, or the reason none is available. */
export function useDirectory(): DirectoryState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}
