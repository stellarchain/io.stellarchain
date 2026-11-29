import { z } from "zod";
import type { Collection } from "./explorer-discovery";
import { ledgerDetailSequence } from "./ledger-detail-read";
import { isOperationDetailRecord, operationDetailId } from "./operation-detail-read";
import { operationParentToken, parseOperationToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTimeAfter, sameRecordedChainTime } from "./recorded-chain-time";
import type { EvidenceOperation } from "./transaction-evidence";

export const OPERATION_RECORDS_PAGE_SIZE = 50;

export function operationRecordsPath(includeFailed: boolean, cursor?: string) {
  const params = new URLSearchParams({ limit: String(OPERATION_RECORDS_PAGE_SIZE), order: "desc" });
  if (includeFailed) params.set("include_failed", "true");
  if (cursor) params.set("cursor", cursor);
  return `/operations?${params}`;
}

export function operationRecordsRequest(url: URL) {
  const params = url.searchParams, cursor = params.get("cursor"), failed = params.get("include_failed");
  if (url.origin !== ORION_ORIGIN || url.pathname !== "/operations" || url.hash || url.username || url.password ||
      params.get("limit") !== String(OPERATION_RECORDS_PAGE_SIZE) || params.get("order") !== "desc" ||
      (failed !== null && failed !== "true") || params.size !== 2 + Number(failed !== null) + Number(cursor !== null)) return null;
  // Orion also accepts and echoes an explicit empty cursor on the first page.
  return { cursor: cursor || null, includeFailed: failed === "true" };
}

const link = z.object({ href: z.string().min(1) }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({
    records: z.array(z.unknown()).max(OPERATION_RECORDS_PAGE_SIZE),
    has_more: z.boolean().optional(), next_cursor: z.string().nullish(),
  }),
  _links: z.looseObject({ self: link, next: link }).nullish(),
  has_more: z.boolean().optional(), next_cursor: z.string().nullish(),
});
export type OperationRecordPage = Collection<EvidenceOperation & { created_at: string }> & { has_more?: boolean; coverage?: unknown };

export function operationRecordOrder(value: unknown) {
  return operationDetailId((value as { id?: unknown } | null)?.id) ?? undefined;
}

function operationToken(value: unknown) {
  const row = value as { id: string; paging_token?: string | null };
  return row.paging_token ?? row.id;
}

export function operationRecordLedger(value: unknown) {
  const id = operationRecordOrder(value), operation = id && parseOperationToid(id);
  return operation && operationParentToken(operation) !== null ? operation.ledger : undefined;
}

function consistentLedger(row: EvidenceOperation) {
  let agreed = operationRecordLedger(row);
  for (const field of [row.ledger, row.ledger_sequence, row.ledger_attr]) {
    if (field == null) continue;
    const ledger = typeof field === "number" || typeof field === "string" ? ledgerDetailSequence(String(field)) : null;
    if (ledger === null || (agreed !== undefined && ledger !== agreed)) return false;
    agreed = ledger;
  }
  return true;
}

function consistentParent(row: EvidenceOperation, base: URL) {
  const transaction = (row._links as { transaction?: { href?: unknown } } | null)?.transaction;
  if (transaction == null) return true;
  if (typeof transaction.href !== "string" || !transaction.href) return false;
  try {
    const link = new URL(transaction.href, base);
    const [, collection, hash, extra] = link.pathname.split("/");
    return link.origin === ORION_ORIGIN && !link.hash && !link.search && !link.username && !link.password &&
      collection === "transactions" && extra === undefined && hash?.toLowerCase() === row.transaction_hash.toLowerCase();
  } catch { return false; }
}

/** Match the requested scope and bind the active next link to the admitted tail. */
export function parseOperationRecordPage(value: unknown, url: URL): OperationRecordPage {
  const request = operationRecordsRequest(url);
  const parsed = pageSchema.safeParse(value);
  const invalid = () => Error("The operation page could not be verified. Please try again.");
  if (!request || !parsed.success) throw invalid();
  const page = parsed.data, rows = page._embedded.records;
  const linkAgrees = (href: string, cursor: string | null) => {
    try {
      const target = operationRecordsRequest(new URL(href, url));
      return target?.includeFailed === request.includeFailed && target.cursor === cursor;
    } catch { return false; }
  };
  if (page._links?.self && !linkAgrees(page._links.self.href, request.cursor)) throw invalid();

  const after = operationDetailId(request.cursor);
  let before = after === null ? null : BigInt(after);
  let priorTime: string | undefined, tail: string | undefined;
  const tokens = new Set<string>();
  for (const row of rows) {
    const id = operationRecordOrder(row);
    if (!id) throw invalid();
    const token = operationToken(row);
    if (typeof token !== "string" || !token.trim() || token === request.cursor || tokens.has(token)) throw invalid();
    const opaque = !/^\d+$/.test(token);
    const details = opaque || (row as Partial<EvidenceOperation>).paging_token === null
      ? { ...row as EvidenceOperation, paging_token: undefined } : row;
    if (!isOperationDetailRecord(details, id) || !consistentLedger(details) || !consistentParent(details, url) ||
        (!request.includeFailed && details.transaction_successful === false)) throw invalid();
    const order = BigInt(id);
    if ((before !== null && order >= before) || (priorTime && recordedChainTimeAfter(details.created_at, priorTime))) throw invalid();
    before = order;
    priorTime = details.created_at;
    tail = token;
    tokens.add(token);
  }
  const { has_more: topMore, next_cursor: topNext } = page;
  const { has_more: nestedMore, next_cursor: nestedNext } = page._embedded;
  if (topMore !== undefined && nestedMore !== undefined && topMore !== nestedMore) throw invalid();
  const more = topMore ?? nestedMore ?? (topNext != null || nestedNext != null ? true : undefined);
  if (tail === undefined && more === true) throw invalid();
  if (tail !== undefined && more !== false) {
    const next = page._links?.next;
    if ((next && !linkAgrees(next.href, tail)) || (topNext != null && topNext !== tail) ||
        (nestedNext != null && nestedNext !== tail)) throw invalid();
  }
  const wire = value as OperationRecordPage;
  return more === wire.has_more ? wire : { ...wire, has_more: more };
}

export function validateOperationRecordRefresh(previous: OperationRecordPage, next: OperationRecordPage) {
  const incoming = new Map(next._embedded.records.map(row => [operationRecordOrder(row), row]));
  for (const row of previous._embedded.records) {
    const match = incoming.get(operationRecordOrder(row));
    if (match && (match.transaction_hash.toLowerCase() !== row.transaction_hash.toLowerCase() ||
        !sameRecordedChainTime(match.created_at, row.created_at) ||
        (typeof match.transaction_successful === "boolean" && typeof row.transaction_successful === "boolean" &&
          match.transaction_successful !== row.transaction_successful))) {
      throw Error("The operation page contradicts a loaded operation. Please try again.");
    }
  }
}

export function validateOperationRecordContinuation(previous: OperationRecordPage, next: OperationRecordPage) {
  const last = previous._embedded.records.at(-1), first = next._embedded.records[0];
  if (!last || !first) return;
  const heldCursors = new Set(previous._embedded.records.map(operationToken));
  if (BigInt(first.id) >= BigInt(last.id) || recordedChainTimeAfter(first.created_at, last.created_at) ||
      next._embedded.records.some(row => heldCursors.has(operationToken(row)))) {
    throw Error("The operation page could not be verified against the loaded records. Please try again.");
  }
}
