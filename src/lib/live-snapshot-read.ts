import { isLedgerRecordEvidence } from "./ledger-detail-read";
import { isLedgerSequence } from "./ledger-sequence";
import { OrionHttpError } from "./orion-error";
import { recordedChainTime } from "./recorded-chain-time";
import { isTransactionHash, isUnsignedIntegerString } from "./transaction-identity";

// The transaction page is the whole live window: the newest 120, as each ledger leaves them.
const limits = { ledgers: 60, transactions: 120 };
type SnapshotCollection = keyof typeof limits;

export function liveSnapshotPath(collection: SnapshotCollection) {
  const query = new URLSearchParams({ limit: String(limits[collection]), order: "desc" });
  if (collection === "transactions") query.set("include_failed", "true");
  query.sort();
  return `/${collection}?${query}`;
}

export function liveSnapshotCollection(url: URL): SnapshotCollection | undefined {
  const path = url.pathname + url.search;
  if (path === liveSnapshotPath("ledgers")) return "ledgers";
  if (path === liveSnapshotPath("transactions")) return "transactions";
}

const isCount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function isSnapshotRecord(collection: SnapshotCollection, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !row.id || !isUnsignedIntegerString(row.paging_token)) return false;
  if (collection === "ledgers") {
    return isLedgerSequence(row.sequence) && isLedgerRecordEvidence(row, row.sequence);
  }
  return isTransactionHash(row.hash) && isLedgerSequence(row.ledger) && typeof row.successful === "boolean" &&
    typeof row.source_account === "string" && row.source_account.length > 0 &&
    (isUnsignedIntegerString(row.fee_charged) || isCount(row.fee_charged)) &&
    isCount(row.operation_count) && recordedChainTime.safeParse(row.created_at).success;
}

/** What a live transaction row shows. A full record also carries its envelope, result and meta: about 11 KB. */
export const LIVE_TRANSACTION_FIELDS = [
  "id", "paging_token", "hash", "ledger", "successful", "source_account", "fee_charged", "operation_count", "created_at",
] as const;

/** What a listed transaction's row, search and export read: the same, and its memo. A full record is about 13 KB. */
export const TRANSACTION_ROW_FIELDS = [...LIVE_TRANSACTION_FIELDS, "memo_type", "memo"] as const;

/**
 * The live transaction page as the relay serves it: admitted records, reduced to the fields a row shows.
 * Every such field is a string, a boolean or a small integer, so nothing is rounded on the way.
 */
export function liveTransactionPage(records: readonly Record<string, unknown>[]): string {
  const rows = records.map(record => Object.fromEntries(LIVE_TRANSACTION_FIELDS.map(field => [field, record[field]])));
  return JSON.stringify({ _embedded: { records: rows } });
}

// Validate the overview's bounded window while retaining exact wire cursors.
export function parseLiveSnapshotRecords<T>(collection: SnapshotCollection, value: unknown): T[] {
  const page = value as { _embedded?: { records?: unknown }; has_more?: unknown } | null;
  const records = page?._embedded?.records;
  if (!Array.isArray(records) || records.length > limits[collection] ||
      (!records.length && page?.has_more === true) || records.some(record => !isSnapshotRecord(collection, record))) {
    const resource = collection === "ledgers" ? "ledger" : "transaction";
    throw new OrionHttpError(502, `The live ${resource} feed returned an invalid response. Please try again.`);
  }
  return records;
}
