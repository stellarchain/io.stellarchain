import { z } from "zod";
import { ledgerDetailSequence } from "./ledger-detail-read";
import { operationDetailId } from "./operation-detail-read";
import { operationParentToken, parseOperationToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { isTransactionHash } from "./transaction-identity";
import type { EvidenceOperation } from "./transaction-evidence";

const PAGE_SIZE = 50;
const cursorSchema = z.string().min(1).max(4096);
const operation = z.looseObject({
  id: z.string().refine(id => operationDetailId(id) !== null),
  paging_token: cursorSchema.optional(),
  ledger: z.number().int().optional(),
  ledger_sequence: z.number().int().optional(),
  type: z.string().min(1),
  source_account: z.string().min(1),
  transaction_hash: z.custom<string>(isTransactionHash),
  transaction_successful: z.boolean().optional(),
  created_at: recordedChainTime,
});
const link = z.object({ href: cursorSchema }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(operation).max(PAGE_SIZE) }),
  _links: z.looseObject({ self: link, next: link }).nullish(),
  has_more: z.boolean().optional(),
});

export function ledgerOperationRequest(url: URL) {
  const [, collection, id, records, extra] = url.pathname.split("/");
  const ledger = collection === "ledgers" && records === "operations" && extra === undefined
    ? ledgerDetailSequence(id) : null;
  const params = url.searchParams, cursor = params.get("cursor");
  if (ledger === null || url.origin !== ORION_ORIGIN || url.hash || url.username || url.password ||
      params.get("limit") !== String(PAGE_SIZE) || params.get("order") !== "desc" || params.get("include_failed") !== "true" ||
      params.size !== (cursor === null ? 3 : 4) || (cursor !== null && !cursorSchema.safeParse(cursor).success)) return null;
  return { ledger, cursor };
}

function operationRequest(path: string) {
  try { return ledgerOperationRequest(new URL(path, ORION_ORIGIN)); }
  catch { return null; }
}

function witnessedOperation(value: unknown) {
  const id = operationDetailId(value), toid = id && parseOperationToid(id);
  return toid && operationParentToken(toid) !== null ? toid : null;
}

export function ledgerOperationOrderingValue(value: unknown) {
  return witnessedOperation((value as { id?: unknown } | null)?.id)?.id;
}

/** Admit a ledger page only when every record has an agreeing ledger witness. */
export function parseLedgerOperationPage(value: unknown, path: string) {
  const request = operationRequest(path), parsed = pageSchema.safeParse(value);
  const error = () => Error("The ledger operation page could not be verified. Please try again.");
  if (!request || !parsed.success) throw error();
  const page = parsed.data, rows = page._embedded.records;
  const start = witnessedOperation(request.cursor);
  if ((!rows.length && page.has_more === true) || (start && start.ledger !== request.ledger)) throw error();
  let previous = start ? BigInt(start.id) : null;
  const ids = new Set<string>(), tokens = new Set<string>();
  for (const row of rows) {
    const id = operationDetailId(row.id)!, position = witnessedOperation(id);
    const token = row.paging_token ?? row.id, tokenPosition = witnessedOperation(token);
    const reportedLedger = row.ledger ?? row.ledger_sequence ?? position?.ledger;
    if (reportedLedger !== request.ledger || (row.ledger_sequence !== undefined && row.ledger_sequence !== request.ledger) ||
        (position && position.ledger !== request.ledger) || (tokenPosition && tokenPosition.id !== id) ||
        ids.has(id) || tokens.has(token) || token === request.cursor) throw error();
    if (position) {
      const order = BigInt(position.id);
      if (previous !== null && order >= previous) throw error();
      previous = order;
    }
    ids.add(id);
    tokens.add(token);
  }

  const { self, next } = page._links ?? {};
  const agrees = (href: string, cursor: string | null) => {
    const reported = operationRequest(href);
    return reported?.ledger === request.ledger && reported.cursor === cursor;
  };
  if (self && !agrees(self.href, request.cursor)) throw error();
  const last = rows.at(-1);
  if (next && last && page.has_more !== false && !agrees(next.href, last.paging_token ?? last.id)) throw error();
  return { ...page, _links: { ...page._links, next: next ?? undefined } };
}

export function validateLedgerOperationContinuation(previous: readonly EvidenceOperation[], incoming: readonly EvidenceOperation[]) {
  const ids = new Set<string>(), tokens = new Set<unknown>();
  let ceiling: bigint | null = null;
  for (const row of previous) {
    ids.add(operationDetailId(row.id)!);
    tokens.add(row.paging_token ?? row.id);
    const position = witnessedOperation(row.id);
    if (position) ceiling = BigInt(position.id);
  }
  for (const row of incoming) {
    if (ids.has(operationDetailId(row.id)!) || tokens.has(row.paging_token ?? row.id)) {
      throw Error("The ledger operation continuation repeated an operation. Please try again.");
    }
    const position = witnessedOperation(row.id);
    if (position && ceiling !== null && BigInt(position.id) >= ceiling) {
      throw Error("The ledger operation continuation is out of order. Please try again.");
    }
  }
}
