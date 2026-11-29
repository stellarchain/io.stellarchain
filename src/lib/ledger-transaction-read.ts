import { z } from "zod";
import { parseLedgerSequence } from "./ledger-sequence";
import { parseTransactionToid } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { recordedChainTime } from "./recorded-chain-time";
import { isTransactionAddress, isTransactionHash } from "./transaction-identity";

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

export function ledgerTransactionRequest(url: URL) {
  const [, collection, id, records, extra] = url.pathname.split("/");
  const ledger = collection === "ledgers" && records === "transactions" && extra === undefined
    ? parseLedgerSequence(id) : null;
  const params = url.searchParams, cursor = params.get("cursor"), limit = params.get("limit");
  if (ledger === null || url.origin !== ORION_ORIGIN || url.hash || url.username || url.password ||
      (limit !== "50" && limit !== "200") || params.get("order") !== "desc" || params.get("include_failed") !== "true" ||
      params.size !== (cursor === null ? 3 : 4) || cursor === "") return null;
  const order = parseTransactionToid(cursor);
  if (order && order.ledger !== ledger) return null;
  return { ledger, cursor, limit: Number(limit) };
}

function sourceRequest(path: string) {
  try { return ledgerTransactionRequest(new URL(path, ORION_ORIGIN)); }
  catch { return null; }
}

/** Ledger membership and fee evidence for both the table and the fee walk. */
export function parseLedgerTransactionPage(value: unknown, path: string) {
  const request = sourceRequest(path);
  const parsed = pageSchema.safeParse(value);
  const error = () => Error("The ledger transaction page could not be verified. Please try again.");
  if (!request || !parsed.success) throw error();
  const page = parsed.data, rows = page._embedded.records;
  if (rows.length > request.limit || (!rows.length && page.has_more === true)) throw error();

  const hashes = new Set<string>(), cursors = new Set<string>();
  const cursor = parseTransactionToid(request.cursor);
  let previous = cursor ? BigInt(cursor.id) : null;
  for (const row of rows) {
    const hash = row.hash.toLowerCase(), order = parseTransactionToid(row.paging_token);
    const token = order?.id ?? row.paging_token;
    if (row.ledger !== request.ledger || hashes.has(hash) || cursors.has(token) || row.paging_token === request.cursor) throw error();
    if (order) {
      const current = BigInt(order.id);
      if (order.ledger !== request.ledger || (previous !== null && current >= previous)) throw error();
      previous = current;
    }
    hashes.add(hash);
    cursors.add(token);
  }

  const { self, next } = page._links ?? {};
  const agrees = (href: string, cursor: string | null) => {
    const reported = sourceRequest(href);
    return reported?.ledger === request.ledger && reported.limit === request.limit && reported.cursor === cursor;
  };
  if (self && !agrees(self.href, request.cursor)) throw error();
  if (next && rows.length && page.has_more !== false && !agrees(next.href, rows.at(-1)!.paging_token)) throw error();
  return { ...page, _links: { ...page._links, next: next ?? undefined } };
}

export function validateLedgerTransactionContinuation(
  previous: readonly { hash: string; paging_token: string }[],
  incoming: readonly { hash: string; paging_token: string }[],
) {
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
      throw Error("The ledger transaction continuation repeated a transaction. Please try again.");
    }
    if (order !== null && ceiling !== null && BigInt(order) >= ceiling) {
      throw Error("The ledger transaction continuation is out of order. Please try again.");
    }
  }
}
