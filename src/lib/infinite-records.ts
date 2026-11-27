import type { Collection } from "./explorer-discovery";

export function mergeRecordPages<T>(pages: T[][]): T[] {
  const unique = new Map<string, T>();
  for (const row of pages.flat()) {
    const key = recordIdentity(row);
    if (!unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()];
}
export function recordIdentity(value: unknown): string {
  if (!value || typeof value !== "object") return JSON.stringify(value);
  const row = value as Record<string, unknown>;
  return String(row.paging_token ?? row.id ?? row.hash ?? row.contract_id ?? row.account_id ?? row.account ??
    (row.asset_code && row.asset_issuer ? String(row.asset_code) + ":" + String(row.asset_issuer) : JSON.stringify(row)));
}
/**
 * The SSE form of a newest-first list path: same filters, `cursor=now`, and no
 * paging params. Used only as a "new records exist" signal.
 */
export function streamPath(path: string): string {
  const url = new URL(path, "https://explorer.invalid");
  for (const key of ["limit", "order", "cursor", "join", "fields"]) url.searchParams.delete(key);
  url.searchParams.set("cursor", "now");
  return url.pathname + url.search;
}
export function nextRecordPath(path: string, page: Collection<unknown> & { has_more?: boolean }): string | null {
  const rows = page._embedded.records;
  const url = new URL(path, "https://explorer.invalid");
  const limit = Number(url.searchParams.get("limit") ?? 50);
  // A short page only ends the list when the server gives no next link: some
  // indexes (e.g. contract transactions) return fewer rows than requested
  // while more remain. An empty page always ends it.
  const linkedNext = Boolean(page._links?.next?.href);
  if (!rows.length || page.has_more === false || (page.has_more !== true && rows.length < limit && !linkedNext)) return null;
  const last = rows.at(-1) as Record<string, unknown>;
  let cursor = String(last.paging_token ?? last.id ?? last.contract_id ?? last.account_id ?? last.account ?? "");
  try {
    const linked = page._links?.next?.href;
    if (linked) cursor = new URL(linked, "https://explorer.invalid").searchParams.get("cursor") || cursor;
  } catch { /* Keep the record's cursor when an upstream link is malformed. */ }
  if (!cursor || cursor === url.searchParams.get("cursor")) return null;
  url.searchParams.set("cursor", cursor);
  return url.pathname + url.search;
}
