import { z } from "zod";
import { isLedgerRecordEvidence } from "./ledger-detail-read";
import { ledgerSequenceFromPagingToken } from "./ledger-sequence";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { sameRecordedChainTime } from "./recorded-chain-time";

export const LEDGER_COLLECTION_PAGE_SIZE = 50;
const headPath = `/ledgers?limit=${LEDGER_COLLECTION_PAGE_SIZE}&order=desc`;

export function ledgerCollectionPath(cursor?: string) {
  return cursor ? headPath + "&cursor=" + encodeURIComponent(cursor) : headPath;
}

export function ledgerCollectionRequest(url: URL) {
  const params = url.searchParams, cursor = params.get("cursor");
  if (url.pathname !== "/ledgers" || url.origin !== ORION_ORIGIN || url.username || url.password || url.hash ||
      params.get("limit") !== String(LEDGER_COLLECTION_PAGE_SIZE) || params.get("order") !== "desc" ||
      params.size !== (cursor === null ? 2 : 3) || (cursor?.length ?? 0) > 4096) return null;
  return { cursor: cursor || null };
}

const ledger = z.looseObject({
  id: z.string().min(1).optional(),
  sequence: z.number(),
  paging_token: z.string().min(1).max(4096),
}).transform((row, ctx) => {
  if (isLedgerRecordEvidence(row, row.sequence)) return { ...row, id: row.id ?? row.hash };
  ctx.addIssue({ code: "custom", message: "Invalid ledger evidence" });
  return z.NEVER;
});
const link = z.looseObject({ href: z.string().min(1).max(4096) }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(ledger).max(LEDGER_COLLECTION_PAGE_SIZE) }),
  _links: z.looseObject({ self: link, next: link }).nullish(),
  coverage: z.unknown().optional(),
  has_more: z.boolean().optional(),
});

function verificationError() {
  return Error("The ledger page could not be verified. Please try again.");
}

export function parseLedgerCollectionPage(value: unknown, url: URL) {
  const request = ledgerCollectionRequest(url);
  const parsed = pageSchema.safeParse(value);
  if (!request || !parsed.success) throw verificationError();
  const page = parsed.data, rows = page._embedded.records;
  if (!rows.length && page.has_more === true) throw verificationError();

  const hashes = new Set<string>();
  let ceiling = ledgerSequenceFromPagingToken(request.cursor) ?? Infinity;
  for (const row of rows) {
    const hash = row.hash.toLowerCase();
    if (row.sequence >= ceiling || hashes.has(hash)) throw verificationError();
    ceiling = row.sequence;
    hashes.add(hash);
  }

  const agrees = (href: string, cursor: string | null) => {
    try { return ledgerCollectionRequest(new URL(href, url))?.cursor === cursor; }
    catch { return false; }
  };
  const { self, next } = page._links ?? {};
  const last = rows.at(-1);
  if (self && !agrees(self.href, request.cursor)) throw verificationError();
  if (next && last && page.has_more !== false && !agrees(next.href, last.paging_token)) throw verificationError();
  return { ...page, _links: { ...page._links, next: next ?? undefined } };
}

export type LedgerCollectionPage = ReturnType<typeof parseLedgerCollectionPage>;

export function validateLedgerCollectionContinuation(previous: LedgerCollectionPage, incoming: LedgerCollectionPage) {
  const prior = previous._embedded.records, last = prior.at(-1);
  const hashes = new Set(prior.map(row => row.hash.toLowerCase()));
  if (last && incoming._embedded.records.some(row => row.sequence >= last.sequence || hashes.has(row.hash.toLowerCase()))) {
    throw Error("The ledger continuation does not follow the loaded ledgers. Please try again.");
  }
}

export function validateLedgerCollectionRefresh(previous: LedgerCollectionPage, incoming: LedgerCollectionPage) {
  const prior = previous._embedded.records;
  const bySequence = new Map(prior.map(row => [row.sequence, row]));
  const sequencesByHash = new Map(prior.map(row => [row.hash.toLowerCase(), row.sequence]));
  for (const row of incoming._embedded.records) {
    const hash = row.hash.toLowerCase();
    const held = bySequence.get(row.sequence);
    if ((held && (held.hash.toLowerCase() !== hash || !sameRecordedChainTime(held.closed_at, row.closed_at))) ||
        (sequencesByHash.get(hash) ?? row.sequence) !== row.sequence) {
      throw Error("The ledger page contradicts a loaded ledger. Please try again.");
    }
  }
}
