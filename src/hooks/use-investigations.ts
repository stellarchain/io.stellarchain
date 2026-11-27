"use client";
import { useMemo, useSyncExternalStore } from "react";
import {
  createPersonalSnapshotReader,
  parsePersonal,
  entityKey,
  type PersonalState,
  type SavedView,
} from "@/lib/investigations";
import type { EntityRef } from "@/lib/stellar-model";
const KEY = "stellarchain:investigations:v1",
  EVENT = "stellarchain-investigations";
const readSnapshot = createPersonalSnapshotReader();
const subscribe = (callback: () => void) => {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
};
const snapshot = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
export function useInvestigations() {
  const json = useSyncExternalStore(subscribe, snapshot, () => "");
  const state = useMemo(
    () => readSnapshot(json),
    [json],
  );
  const update = (fn: (state: PersonalState) => PersonalState) => {
    try {
      const current = parsePersonal(localStorage.getItem(KEY) ?? "{}");
      localStorage.setItem(KEY, JSON.stringify(fn(current)));
      window.dispatchEvent(new Event(EVENT));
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
