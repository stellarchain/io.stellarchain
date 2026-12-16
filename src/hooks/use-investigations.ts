"use client";
import { useMemo, useSyncExternalStore } from "react";
import { trackExplorerAction } from "@/lib/google-events";
import { createChainStorageChannel } from "@/lib/browser-storage-channel";
import {
  collectWatchedEntities,
  createPersonalSnapshotReader,
  parsePersonal,
  entityKey,
  PERSONAL_ENTITY_LIMIT,
  PERSONAL_VIEW_LIMIT,
  watchedAssetId,
  type PersonalState,
  type SavedView,
} from "@/lib/investigations";
import type { EntityRef } from "@/lib/stellar-model";
const storage = createChainStorageChannel("stellarchain:investigations:v1", "stellarchain-investigations", "");
const readSnapshot = createPersonalSnapshotReader();

function usePersonalState() {
  const json = useSyncExternalStore(storage.subscribe, storage.getSnapshot, storage.getServerSnapshot);
  return useMemo(() => readSnapshot(json), [json]);
}

export function useInvestigations() {
  const state = usePersonalState();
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
      const matches = (entry: PersonalState["entities"][number]) => entityKey(entry.ref) === entityKey(ref);
      const remove = state.entities.some(matches);
      let changed = false;
      const saved = update((s) => {
        if (s.entities.some(matches) !== remove) return s;
        changed = true;
        if (remove) return { ...s, entities: s.entities.filter(entry => !matches(entry)) };
        const added = { ref, label: s.labels[entityKey(ref)] ?? "", addedAt: new Date().toISOString() };
        return { ...s, entities: [added, ...s.entities].slice(0, PERSONAL_ENTITY_LIMIT) };
      });
      if (saved && changed) trackExplorerAction(remove ? "watchlist_remove" : "watchlist_add");
      return saved;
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
        ].slice(0, PERSONAL_VIEW_LIMIT),
      })),
    removeView: (id: string) =>
      update((s) => ({ ...s, views: s.views.filter((v) => v.id !== id) })),
    restoreView: (view: SavedView) => view.url,
  };
}

// Asset watches have their own stored format and keep their legacy keys.
const assetWatchlist = createChainStorageChannel("stellarchain:watchlist:v1", "stellarchain-watchlist", "[]");
const watchlistIds = (json: string): string[] => {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
};

export function readLocalInvestigations() {
  return { personal: parsePersonal(storage.read() ?? "{}"), assets: watchlistIds(assetWatchlist.read() ?? "[]") };
}

export function updateLocalInvestigations(merge: (current: ReturnType<typeof readLocalInvestigations>) => PersonalState | null) {
  const result = merge(readLocalInvestigations());
  if (result) storage.write(JSON.stringify(result));
}

function useWatchedEntityState() {
  const personal = usePersonalState();
  const stored = useSyncExternalStore<string | null>(assetWatchlist.subscribe, assetWatchlist.getSnapshot, () => null);
  const watched = useMemo(() => collectWatchedEntities(personal, stored === null ? [] : watchlistIds(stored)), [personal, stored]);
  return { watched, ready: stored !== null };
}

export function useWatchedEntities() {
  return useWatchedEntityState().watched;
}

export function useAssetWatchlist() {
  const { watched, ready } = useWatchedEntityState();
  const ids = useMemo(() => watched.filter(({ ref }) => ref.kind === "asset").map(({ ref }) => ref.id), [watched]);
  const has = (id: string) => ids.includes(watchedAssetId(id));
  const toggle = (id: string) => {
    try {
      // Another tab's storage event may not have reached this render yet.
      const current = watchlistIds(assetWatchlist.read() ?? "[]");
      const personal = parsePersonal(storage.read() ?? "{}");
      const key = watchedAssetId(id);
      const matches = (stored: string) => watchedAssetId(stored) === key;
      const inPersonal = (entry: PersonalState["entities"][number]) => entry.ref.kind === "asset" && matches(entry.ref.id);
      // Preserve the Add/Remove action displayed to the user, while merging
      // unrelated saved assets and making same-asset changes idempotent.
      if (has(id)) {
        const next = current.filter(value => !matches(value));
        if (next.length !== current.length) assetWatchlist.write(JSON.stringify(next));
        const entities = personal.entities.filter(entry => !inPersonal(entry));
        if (entities.length !== personal.entities.length) storage.write(JSON.stringify({ ...personal, entities }));
        if (next.length !== current.length || entities.length !== personal.entities.length) trackExplorerAction("watchlist_remove");
      } else if (!current.some(matches) && !personal.entities.some(inPersonal)) {
        assetWatchlist.write(JSON.stringify([...current, id]));
        trackExplorerAction("watchlist_add");
      }
    } catch {}
  };
  return { ids, has, toggle, ready };
}
