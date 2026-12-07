import type { CsvColumn } from "./csv";
import { ledgerOfOperation } from "./account-statement";
import { operationExportSummary } from "./entity-breakdown";
import type { Ledger } from "./stellar-model";
import type { EvidenceOperation } from "./transaction-evidence";

/** Column sets for exporting the rows a list has loaded. Values are the API's own strings. */

/** A transaction as the lists hold it; `fee_charged` and the memo exist on full records only. */
export interface ExportTransaction {
  hash: string;
  ledger: number;
  created_at: string;
  source_account: string;
  successful: boolean;
  operation_count: number;
  fee_charged?: unknown;
  memo_type?: unknown;
  memo?: unknown;
}
const text = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

const TRANSACTION_BASE: readonly CsvColumn<ExportTransaction>[] = [
  { header: "transaction_hash", value: (row) => row.hash },
  { header: "ledger", value: (row) => row.ledger },
  { header: "closed_at_utc", value: (row) => row.created_at },
  { header: "source_account", value: (row) => row.source_account },
  { header: "successful", value: (row) => row.successful },
  { header: "operation_count", value: (row) => row.operation_count },
];
/** Transactions read as full records: with the fee charged and the memo. */
export const TRANSACTION_COLUMNS: readonly CsvColumn<ExportTransaction>[] = [
  ...TRANSACTION_BASE,
  { header: "fee_charged_stroops", type: "number", value: (row) => text(row.fee_charged) },
  { header: "memo_type", value: (row) => text(row.memo_type) },
  { header: "memo", value: (row) => text(row.memo) },
];
/** Transactions projected from operations: the fee and memo were not read, so they have no column. */
export const TRANSACTION_SUMMARY_COLUMNS = TRANSACTION_BASE;

export const OPERATION_COLUMNS: readonly CsvColumn<EvidenceOperation>[] = [
  { header: "operation_id", value: (row) => row.id },
  { header: "ledger", type: "number", value: (row) => ledgerOfOperation(row.id) },
  { header: "closed_at_utc", value: (row) => text(row.created_at) },
  { header: "type", value: (row) => row.type },
  // An export names an issued asset whole: a code alone does not identify it.
  { header: "summary", value: (row) => operationExportSummary(row) },
  { header: "source_account", value: (row) => row.source_account },
  { header: "transaction_successful", value: (row) => row.transaction_successful },
  { header: "transaction_hash", value: (row) => row.transaction_hash },
];

export const LEDGER_COLUMNS: readonly CsvColumn<Ledger>[] = [
  { header: "ledger", value: (row) => row.sequence },
  { header: "closed_at_utc", value: (row) => row.closed_at },
  { header: "successful_transactions", value: (row) => row.successful_transaction_count },
  { header: "failed_transactions", value: (row) => row.failed_transaction_count },
  { header: "operations", value: (row) => row.operation_count },
  { header: "base_fee_stroops", value: (row) => row.base_fee_in_stroops },
  { header: "protocol_version", value: (row) => row.protocol_version },
  { header: "ledger_hash", value: (row) => row.hash },
];

const KINDS: Record<string, string> = { accounts: "Account", ledgers: "Ledger", contracts: "Contract", assets: "Asset", liquidity_pools: "Liquidity pool", transactions: "Transaction" };
const brief = (id: string) => (id.length > 16 ? `${id.slice(0, 6)}-${id.slice(-6)}` : id);

/**
 * The entity a scoped read path belongs to: `/accounts/G…/transactions` is
 * "Account G…". A network-wide path (`/transactions`) has none.
 */
export function exportEntity(path: string): { entity?: string; file: string[] } {
  const [collection, id, rest] = path.split("?")[0].split("/").filter(Boolean);
  if (!rest || !KINDS[collection]) return { file: [] };
  return { entity: `${KINDS[collection]} ${id}`, file: [`${KINDS[collection].toLowerCase().replace(" ", "-")}-${brief(id)}`] };
}
