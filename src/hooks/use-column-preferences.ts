"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Updater, VisibilityState } from "@tanstack/react-table";
import type { createBrowserStorageChannel } from "@/lib/browser-storage-channel";

function readOverrides(raw: string | null, optionalColumns: readonly string[]): VisibilityState {
  const overrides: VisibilityState = {};
  try {
    const saved: unknown = JSON.parse(raw ?? "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return overrides;
    const record = saved as Record<string, unknown>;
    for (const column of optionalColumns) {
      const value = record[column];
      if (typeof value === "boolean") overrides[column] = value;
    }
  } catch {
    return overrides;
  }
  return overrides;
}

export function readColumnPreferences(
  raw: string | null,
  defaults: VisibilityState,
  optionalColumns: readonly string[],
) {
  const overrides = readOverrides(raw, optionalColumns);
  return {
    visibility: { ...defaults, ...overrides },
    hasOverrides: Object.keys(overrides).length > 0,
  };
}

export function updateColumnOverrides(
  latest: string | null,
  visible: VisibilityState,
  defaults: VisibilityState,
  optionalColumns: readonly string[],
  update: Updater<VisibilityState>,
): VisibilityState {
  // A toggle describes a change to what this tab displayed when it was clicked.
  // A direct visibility value (including Reset) replaces the stored preferences.
  const isToggle = typeof update === "function";
  const next = isToggle ? update(visible) : update;
  const overrides = isToggle ? readOverrides(latest, optionalColumns) : {};
  for (const column of optionalColumns) {
    const value = next[column];
    if (isToggle && value === visible[column]) continue;
    if (typeof value === "boolean" && value !== defaults[column]) {
      overrides[column] = value;
    } else {
      delete overrides[column];
    }
  }
  return overrides;
}

export function useColumnPreferences(
  storage: ReturnType<typeof createBrowserStorageChannel>,
  defaults: VisibilityState,
  optionalColumns: readonly string[],
) {
  const raw = useSyncExternalStore(
    storage.subscribe,
    storage.getSnapshot,
    storage.getServerSnapshot,
  );
  const { visibility, hasOverrides } = useMemo(
    () => readColumnPreferences(raw, defaults, optionalColumns),
    [raw, defaults, optionalColumns],
  );
  const setVisibility = (update: Updater<VisibilityState>) => {
    try {
      const latest = typeof update === "function" ? storage.read() : null;
      const overrides = updateColumnOverrides(latest, visibility, defaults, optionalColumns, update);
      storage.write(JSON.stringify(overrides));
    } catch {}
  };
  return { visibility, setVisibility, hasOverrides };
}
