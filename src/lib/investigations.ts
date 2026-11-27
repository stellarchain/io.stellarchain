import type { EntityRef } from "./stellar-model";
export interface SavedEntity {
  ref: EntityRef;
  label: string;
  addedAt: string;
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
export const entityKey = (ref: EntityRef) => `${ref.kind}:${ref.id}`;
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
            .slice(0, 200)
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
            .slice(0, 100)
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
