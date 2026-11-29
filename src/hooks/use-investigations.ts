"use client";
import { useMemo, useSyncExternalStore } from "react";
import { createBrowserStorageChannel } from "@/lib/browser-storage-channel";
import {
  createPersonalSnapshotReader,
  parsePersonal,
  entityKey,
  type PersonalState,
  type SavedView,
} from "@/lib/investigations";
import type { EntityRef } from "@/lib/stellar-model";
const storage = createBrowserStorageChannel("stellarchain:investigations:v1", "stellarchain-investigations", "");
const readSnapshot = createPersonalSnapshotReader();

export function useInvestigations() {
  const json = useSyncExternalStore(storage.subscribe, storage.getSnapshot, storage.getServerSnapshot);
  const state = useMemo(
    () => readSnapshot(json),
    [json],
  );
  const update = (fn: (state: PersonalState) => PersonalState) => {
    try {
      const current = parsePersonal(storage.read() ?? "{}");
      storage.write(JSON.stringify(fn(current)));
      return true;
    } catch {
      return false;
    }
  };
  return {
    ...state,
    isWatched: (ref: EntityRef) =>
      state.entities.some((e) => entityKey(e.ref) === entityKey(ref)),
    toggleEntity: (ref: EntityRef) => {
      // Preserve the displayed action while merging another tab's latest data.
      const remove = state.entities.some((e) => entityKey(e.ref) === entityKey(ref));
      return update((s) => ({
        ...s,
        entities: remove
          ? s.entities.filter((e) => entityKey(e.ref) !== entityKey(ref))
          : s.entities.some((e) => entityKey(e.ref) === entityKey(ref))
            ? s.entities
          : [
              {
                ref,
                label: s.labels[entityKey(ref)] ?? "",
                addedAt: new Date().toISOString(),
              },
              ...s.entities,
            ].slice(0, 200),
      }));
    },
    setLabel: (ref: EntityRef, label: string) =>
      update((s) => ({
        ...s,
        labels: { ...s.labels, [entityKey(ref)]: label.trim().slice(0, 60) },
        entities: s.entities.map((e) =>
          entityKey(e.ref) === entityKey(ref)
            ? { ...e, label: label.trim().slice(0, 60) }
            : e,
        ),
      })),
    remember: (query: string, ref: EntityRef) =>
      update((s) => ({
        ...s,
        recent: [
          { query, ref, at: new Date().toISOString() },
          ...s.recent.filter((r) => entityKey(r.ref) !== entityKey(ref)),
        ].slice(0, 8),
      })),
    saveView: (name: string, url: string) =>
      update((s) => ({
        ...s,
        views: [
          {
            id: crypto.randomUUID(),
            name: name.trim().slice(0, 80),
            url,
            createdAt: new Date().toISOString(),
          },
          ...s.views.filter((v) => v.url !== url),
        ].slice(0, 100),
      })),
    removeView: (id: string) =>
      update((s) => ({ ...s, views: s.views.filter((v) => v.id !== id) })),
    restoreView: (view: SavedView) => view.url,
  };
}

// Asset watches have their own stored format and keep their legacy keys.
const assetWatchlist = createBrowserStorageChannel("stellarchain:watchlist:v1", "stellarchain-watchlist", "[]");
const watchlistIds = (json: string): string[] => {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};
export function useAssetWatchlist() {
  const stored = useSyncExternalStore(assetWatchlist.subscribe, assetWatchlist.getSnapshot, assetWatchlist.getServerSnapshot);
  const ids = watchlistIds(stored);
  const toggle = (id: string) => {
    try {
      // Another tab's storage event may not have reached this render yet.
      const current = watchlistIds(assetWatchlist.read() ?? "[]");
      // Preserve the Add/Remove action displayed to the user, while merging
      // unrelated saved assets and making same-asset changes idempotent.
      const next = ids.includes(id)
        ? current.filter((v) => v !== id)
        : current.includes(id) ? current : [...current, id];
      assetWatchlist.write(JSON.stringify(next));
    } catch {}
  };
  return { ids, toggle };
}
