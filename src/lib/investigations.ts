import type { EntityRef } from "./stellar-model";
export interface SavedEntity {
  ref: EntityRef;
  label: string;
  addedAt: string | null;
}
export interface SavedView {
  id: string;
  name: string;
  url: string;
  createdAt: string;
}
export interface RecentSearch {
  query: string;
  ref: EntityRef;
  at: string;
}
export interface PersonalState {
  entities: SavedEntity[];
  views: SavedView[];
  recent: RecentSearch[];
  labels: Record<string, string>;
}
export const EMPTY_PERSONAL: PersonalState = {
  entities: [],
  views: [],
  recent: [],
  labels: {},
};
export const PERSONAL_STORAGE_ERROR =
  "Could not save in this browser. Allow site storage or free up space, then try again.";
export const PERSONAL_ENTITY_LIMIT = 200;
export const PERSONAL_VIEW_LIMIT = 100;
export const entityKey = (ref: EntityRef) => `${ref.kind}:${ref.id}`;

export function watchedAssetId(id: string) {
  return id === "native" || id.toUpperCase() === "XLM" ? "XLM" : id;
}

export interface WatchedEntity {
  ref: EntityRef;
  labelRef: EntityRef;
  addedAt: string | null;
}

/** One logical watchlist across the personal and legacy asset stores. */
export function collectWatchedEntities(personal: PersonalState, assets: readonly string[]): WatchedEntity[] {
  const watched = new Map<string, WatchedEntity>();
  const legacyNativeLabel = Object.keys(personal.labels).find(key => key.startsWith("asset:") && key !== "asset:XLM" && watchedAssetId(key.slice(6)) === "XLM");
  const add = (stored: EntityRef, addedAt: string | null) => {
    const ref = stored.kind === "asset" ? { ...stored, id: watchedAssetId(stored.id) } : stored;
    const key = entityKey(ref);
    const previous = watched.get(key);
    // Keep editing the original private label if the canonical one has never been set.
    const fallback = key === "asset:XLM" && legacyNativeLabel ? { ...ref, id: legacyNativeLabel.slice(6) } : undefined;
    const labelRef = [ref, previous?.labelRef, stored, fallback]
      .find(candidate => candidate && Object.hasOwn(personal.labels, entityKey(candidate))) ?? ref;
    watched.set(key, { ref, labelRef, addedAt: previous?.addedAt ?? addedAt });
  };
  for (const entity of personal.entities) add(entity.ref, entity.addedAt ?? null);
  for (const id of assets) add({ kind: "asset", id }, null);
  return [...watched.values()];
}

const kinds = new Set([
  "account",
  "asset",
  "contract",
  "ledger",
  "transaction",
  "operation",
  "pool",
  "claimable",
]);
export const validRef = (value: unknown): value is EntityRef =>
  !!value &&
  typeof value === "object" &&
  kinds.has((value as EntityRef).kind) &&
  typeof (value as EntityRef).id === "string" &&
  (value as EntityRef).id.length > 0 &&
  (value as EntityRef).id.length < 160 &&
  !/[<>\s]/.test((value as EntityRef).id);
export function safeLocalUrl(url: string) {
  // Browser URL parsing can remove controls and turn a local-looking route
  // into an external destination (for example, a tab between two slashes).
  if (/[\u0000-\u001f\u007f]/.test(url)) return false;
  return (
    url.startsWith("/") &&
    !url.startsWith("//") &&
    !url.includes("\\")
  );
}
export function parsePersonal(json: string): PersonalState {
  try {
    const v = JSON.parse(json);
    return {
      entities: Array.isArray(v.entities)
        ? v.entities
            .filter(
              (e: SavedEntity) =>
                e && validRef(e.ref) && typeof e.label === "string",
            )
            .slice(0, PERSONAL_ENTITY_LIMIT)
        : [],
      views: Array.isArray(v.views)
        ? v.views
            .filter(
              (e: SavedView) =>
                e &&
                typeof e.id === "string" &&
                typeof e.name === "string" &&
                typeof e.url === "string" &&
                safeLocalUrl(e.url),
            )
            .slice(0, PERSONAL_VIEW_LIMIT)
        : [],
      recent: Array.isArray(v.recent)
        ? v.recent
            .filter(
              (e: RecentSearch) =>
                e && validRef(e.ref) && typeof e.query === "string",
            )
            .slice(0, 8)
        : [],
      labels:
        v.labels && typeof v.labels === "object"
          ? Object.fromEntries(
              Object.entries(v.labels).filter(
                (entry): entry is [string, string] =>
                  typeof entry[1] === "string" && entry[1].length <= 60,
              ),
            )
          : {},
    };
  } catch {
    return EMPTY_PERSONAL;
  }
}

/** Share one parsed, read-only snapshot; writes still read the latest storage. */
export function createPersonalSnapshotReader() {
  let previous: string | undefined;
  let state = EMPTY_PERSONAL;
  return (json: string): PersonalState => {
    if (json !== previous) {
      previous = json;
      state = json ? parsePersonal(json) : EMPTY_PERSONAL;
    }
    return state;
  };
}
