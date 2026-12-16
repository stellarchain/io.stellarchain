"use client";

import { useSyncExternalStore } from "react";
import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { createBrowserStorageChannel } from "./browser-storage-channel";
import { IS_MAINNET } from "./orion-origin.mjs";

type Choice = "allow" | "decline";
const key = "stellarchain:google-analytics:v1";
const storage = createBrowserStorageChannel(key, key, "");
const lifetime = 180 * 24 * 60 * 60 * 1000;
let writeFailed = false;

function preference(): Choice | "ask" | null {
  if (!IS_MAINNET || process.env.NODE_ENV !== "production" || window.location.origin !== MONITORING_ORIGIN ||
      navigator.doNotTrack === "1" || ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl === true) ||
      writeFailed) return null;
  try {
    // The former "allow" covered template names only. Keep saved declines.
    const match = /^(allow-paths|decline):(\d{13})$/.exec(storage.read() ?? "");
    if (!match) return "ask";
    const age = Date.now() - Number(match[2]);
    if (age < 0 || age >= lifetime) return "ask";
    return match[1] === "allow-paths" ? "allow" : "decline";
  } catch {
    return null;
  }
}

function subscribe(refresh: () => void) {
  const unsubscribe = storage.subscribe(refresh);
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    unsubscribe();
    window.removeEventListener("pageshow", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

export function useAnalyticsPreference() {
  return useSyncExternalStore(subscribe, preference, () => null);
}

export function useAnalyticsConsent() {
  return useAnalyticsPreference() === "allow";
}

export function saveAnalyticsPreference(choice: Choice) {
  try {
    storage.write(`${choice === "allow" ? "allow-paths" : choice}:${Date.now()}`);
  } catch {
    // A failed write must never keep Google running after a withdrawal.
    writeFailed = true;
    try { localStorage.removeItem(key); } catch { /* Storage is disabled. */ }
    window.dispatchEvent(new Event(key));
  }
}
