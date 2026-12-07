import { z } from "zod";
import { parseLedgerSequence } from "./ledger-sequence";
import { TRANSACTION_ROW_FIELDS } from "./live-snapshot-read";
import { parseTransactionToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import {
  isTransactionAddress, isTransactionHash, transactionLedgerAgrees, transactionOuterHashEvidence,
} from "./transaction-identity";

export const GLOBAL_TRANSACTION_COLLECTION_PATH = "/transactions?limit=50&order=desc&include_failed=true";

/** A ledger's transactions, 200 to a page: its list and its fee figures read the same pages. */
export const ledgerTransactionCollectionPath = (ledger: string | number) =>
  `/ledgers/${ledger}/transactions?limit=200&order=desc&include_failed=true`;

const transaction = z.looseObject({
  id: z.string().min(1).optional(),
  hash: z.custom<string>(isTransactionHash),
  ledger: z.number().int(),
  paging_token: z.string().min(1).max(4096),
  successful: z.boolean(),
  source_account: z.custom<string>(isTransactionAddress),
  fee_charged: z.string().regex(/^\d{1,20}$/),
  operation_count: z.number().int().min(0).max(100),
  created_at: recordedChainTime,
}).transform(row => ({ ...row, id: row.id ?? row.hash }));

const link = z.object({ href: z.string().min(1).max(4096) }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(transaction).max(200) }),
  _links: z.looseObject({ self: link, next: link }).nullish(),
  coverage: z.unknown().optional(),
  has_more: z.boolean().optional(),
});

/** Full global and per-ledger transaction reads share the same evidence. */
export function transactionCollectionRequest(url: URL) {
  const global = url.pathname === "/transactions";
  const [, collection, id, records, extra] = url.pathname.split("/");
  const ledger = collection === "ledgers" && records === "transactions" && extra === undefined
    ? parseLedgerSequence(id) : null;
  const params = url.searchParams, cursor = params.get("cursor"), limit = params.get("limit");
  if ((!global && ledger === null) || url.origin !== ORION_ORIGIN || url.hash || url.username || url.password ||
      (limit !== "50" && (global || limit !== "200")) || params.get("order") !== "desc" || params.get("include_failed") !== "true" ||
      params.size !== (cursor === null ? 3 : 4) || cursor === "") return null;
  const order = parseTransactionToid(cursor);
  if (ledger !== null && order && order.ledger !== ledger) return null;
  return { ledger, cursor, limit: Number(limit) };
}

export function parseTransactionCollectionPage(value: unknown, path: string) {
  const error = () => Error(path.startsWith("/ledgers/") || path.startsWith(ORION_ORIGIN + "/ledgers/")
    ? "The ledger transaction page could not be verified. Please try again."
    : "The transaction page could not be verified. Please try again.");
  let url: URL;
  try { url = new URL(path, ORION_ORIGIN); }
  catch { throw error(); }
  const request = transactionCollectionRequest(url);
  const parsed = pageSchema.safeParse(value);
  if (!request || !parsed.success) throw error();
  const page = parsed.data, rows = page._embedded.records;
  if (rows.length > request.limit || (!rows.length && page.has_more === true)) throw error();

  const hashes = new Set<string>(), cursors = new Set<string>();
  const cursor = parseTransactionToid(request.cursor);
  let previous = cursor ? BigInt(cursor.id) : null;
  for (const row of rows) {
    const hash = row.hash.toLowerCase(), order = parseTransactionToid(row.paging_token);
    const token = order?.id ?? row.paging_token;
    if (!transactionLedgerAgrees(row.ledger, order) || (request.ledger !== null && row.ledger !== request.ledger) ||
        transactionOuterHashEvidence(row, hash) !== true ||
        hashes.has(hash) || cursors.has(token) || row.paging_token === request.cursor) throw error();
    if (order) {
      const current = BigInt(order.id);
      if (previous !== null && current >= previous) throw error();
      previous = current;
    }
    hashes.add(hash);
    cursors.add(token);
  }

  const { self, next } = page._links ?? {};
  const agrees = (href: string, cursor: string | null) => {
    try {
      const reported = transactionCollectionRequest(new URL(href, url));
      return reported?.ledger === request.ledger && reported.limit === request.limit && reported.cursor === cursor;
    } catch { return false; }
  };
  if (self && !agrees(self.href, request.cursor)) throw error();
  if (next && rows.length && page.has_more !== false && !agrees(next.href, rows.at(-1)!.paging_token)) throw error();
  return { ...page, _links: { ...page._links, next: next ?? undefined } };
}

/** Whether JSON carries the value exactly: an integer beyond 2^53 has already been rounded by the time it is read. */
function exact(value: unknown): boolean {
  if (typeof value === "number") return !Number.isInteger(value) || Number.isSafeInteger(value);
  if (!value || typeof value !== "object") return true;
  return Object.values(value).every(exact);
}

/**
 * A verified page as the relay serves it: each record reduced to the fields a row shows, with the
 * page's links and coverage. Returns undefined when writing the page again would round a number in it.
 */
export function transactionRowPage(page: ReturnType<typeof parseTransactionCollectionPage>): string | undefined {
  const records = page._embedded.records.map(record => {
    const fields: Record<string, unknown> = record;
    return Object.fromEntries(TRANSACTION_ROW_FIELDS.filter(field => fields[field] !== undefined).map(field => [field, fields[field]]));
  });
  const { self, next } = page._links ?? {};
  const reduced = {
    _links: { ...(self && { self: { href: self.href } }), ...(next && { next: { href: next.href } }) },
    _embedded: { records },
    ...(page.has_more !== undefined && { has_more: page.has_more }),
    ...(page.coverage !== undefined && { coverage: page.coverage }),
  };
  return exact(reduced) ? JSON.stringify(reduced) : undefined;
}

type TransactionPosition = { hash: string; paging_token: string };

export function validateTransactionCollectionContinuation(previous: readonly TransactionPosition[], incoming: readonly TransactionPosition[]) {
  const hashes = new Set<string>(), cursors = new Set<string>();
  let ceiling: bigint | null = null;
  for (const row of previous) {
    const order = parseTransactionToid(row.paging_token)?.id ?? null;
    hashes.add(row.hash.toLowerCase());
    cursors.add(order ?? row.paging_token);
    if (order !== null) ceiling = BigInt(order);
  }
  for (const row of incoming) {
    const order = parseTransactionToid(row.paging_token)?.id ?? null;
    if (hashes.has(row.hash.toLowerCase()) || cursors.has(order ?? row.paging_token)) {
      throw Error("The transaction continuation repeated a transaction. Please try again.");
    }
    if (order !== null && ceiling !== null && BigInt(order) >= ceiling) {
      throw Error("The transaction continuation is out of order. Please try again.");
    }
  }
}

/** A witnessed application order cannot change the finalized transaction it identifies. */
export function validateTransactionCollectionRefresh(previous: readonly TransactionPosition[], incoming: readonly TransactionPosition[]) {
  const knownOrders = new Map<string, string>();
  const knownHashes = new Map<string, string>();
  for (const row of previous) {
    const order = parseTransactionToid(row.paging_token)?.id;
    if (!order) continue;
    const hash = row.hash.toLowerCase();
    knownOrders.set(hash, order);
    knownHashes.set(order, hash);
  }
  for (const row of incoming) {
    const order = parseTransactionToid(row.paging_token)?.id;
    if (!order) continue;
    const hash = row.hash.toLowerCase();
    const observedOrder = knownOrders.get(hash), observedHash = knownHashes.get(order);
    if ((observedOrder !== undefined && observedOrder !== order) || (observedHash !== undefined && observedHash !== hash)) {
      throw Error("The transaction page contradicts a loaded transaction. Please try again.");
    }
  }
}
