import type { Collection } from "./explorer-discovery";

export function mergeRecordPages<T>(pages: T[][], identify: (record: T) => string = recordIdentity): T[] {
  const unique = new Map<string, T>();
  for (const row of pages.flat()) {
    const key = identify(row);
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

const MAX_BRIDGE_RECORDS = 200;

type RecordOrderingValue = (record: unknown) => unknown;

const pagingToken: RecordOrderingValue = record => (record as { paging_token?: unknown } | null)?.paging_token;

function descendingCursors(records: unknown[], orderingValue: RecordOrderingValue): string[] | null {
  const cursors: string[] = [];
  let previous: bigint | undefined;
  for (const row of records) {
    const cursor = orderingValue(row);
    if (typeof cursor !== "string" || !/^\d{1,20}$/.test(cursor)) return null;
    const current = BigInt(cursor);
    if (previous !== undefined && current >= previous) return null;
    cursors.push(cursor);
    previous = current;
  }
  return cursors;
}

/** Keep the original page evidence for records that rolled off a finalized live head. */
export function bridgeLiveHead<T extends Collection<unknown>>(
  before: T, incoming: T, bridge: T[],
  { pages, keepWidth = false, orderingValue, recordKey, path }: {
    pages?: readonly T[];
    keepWidth?: boolean;
    /** Supply the finalized order when it is distinct from the provider's paging token. */
    orderingValue?: RecordOrderingValue;
    /** Admit an unchanged opaque head by its independent record identities. */
    recordKey?: (record: unknown) => string;
    /** Read path used to compare the opaque head's effective continuation. */
    path?: string;
  } = {},
): T[] | "stale" | null {
  const beforeRows = before._embedded.records, incomingRows = incoming._embedded.records;
  const sameIdentitySequence = (key: (row: unknown) => string) =>
    beforeRows.length === incomingRows.length && beforeRows.every((row, index) => key(row) === key(incomingRows[index]));
  const prior = descendingCursors(beforeRows, orderingValue ?? pagingToken);
  if (!prior?.length) {
    if (!path || !orderingValue || !recordKey || !beforeRows.length) return null;
    return sameIdentitySequence(recordKey) &&
      nextRecordPath(path, before) === nextRecordPath(path, incoming) ? bridge : null;
  }
  const next = descendingCursors(incomingRows, orderingValue ?? pagingToken);
  if (!next?.length || (keepWidth && next.length < prior.length)) return "stale";
  // Until a page is admitted, an unchanged head can still replace its first continuation.
  if (path && orderingValue && recordKey && !bridge.length && !pages?.length &&
      sameIdentitySequence(recordKey) && prior.every((order, index) => order === next[index]) &&
      nextRecordPath(path, before) !== nextRecordPath(path, incoming)) return null;
  if (BigInt(next[0]) < BigInt(prior[0])) return "stale";

  // The new suffix must match the old prefix in order. A single overlapping
  // record elsewhere cannot prove that the two windows connect.
  const offset = next.indexOf(prior[0]);
  if (offset < 0) return BigInt(next[next.length - 1]) > BigInt(prior[0]) ? null : "stale";
  if (!next.slice(offset, offset + prior.length).every((cursor, index) => cursor === prior[index])) return "stale";
  const extension = next.slice(offset + prior.length);
  if (extension.length) {
    const order = orderingValue ?? recordIdentity;
    const known = [...new Set([...bridge, ...(pages ?? [])].flatMap(page => page._embedded.records.map(order)))];
    if (!extension.slice(0, known.length).every((cursor, index) => cursor === known[index])) return "stale";
    // An active continuation cannot keep its cursor when the head covers new rows beyond it.
    if (pages && extension.length > known.length) return null;
    let skip = extension.length;
    return bridge.flatMap(page => {
      const records = page._embedded.records.slice(skip);
      skip = Math.max(0, skip - page._embedded.records.length);
      return records.length ? [{ ...page, _embedded: { ...page._embedded, records } }] : [];
    });
  }
  const rolledOff = before._embedded.records.slice(next.length - offset);
  if (!rolledOff.length) return bridge;
  if (rolledOff.length + bridge.reduce((total, page) => total + page._embedded.records.length, 0) > MAX_BRIDGE_RECORDS) return null;
  return [{ ...before, _embedded: { ...before._embedded, records: rolledOff } }, ...bridge];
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
export function recordRequestCursor(path: string): string | null {
  return new URL(path, "https://explorer.invalid").searchParams.get("cursor");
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
