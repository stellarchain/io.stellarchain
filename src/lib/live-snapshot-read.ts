import { isLedgerRecordEvidence } from "./ledger-detail-read";
import { isLedgerSequence } from "./ledger-sequence";
import { OrionHttpError } from "./orion-error";
import { recordedChainTime } from "./recorded-chain-time";
import { isTransactionHash, isUnsignedIntegerString } from "./transaction-identity";

const limits = { ledgers: 60, transactions: 80 };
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
