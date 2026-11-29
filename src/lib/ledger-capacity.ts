import type { Ledger } from "./stellar-model";

export interface LedgerCapacity {
  used: number;
  limit: number;
  percent: number;
  barValue: number;
  unit: "operations" | "transactions";
}
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Horizon capacity: transaction-set operations / the reported ledger limit.
 * Protocols before 11 measured that limit in transactions. This is not a
 * measurement of Soroban's separate compute, storage or execution-lane limits.
 */
export function ledgerCapacity(ledger: Ledger): LedgerCapacity | null {
  const limit = ledger.max_tx_set_size;
  if (!count(limit) || !limit || !count(ledger.protocol_version) || !ledger.protocol_version) return null;
  const modern = ledger.protocol_version >= 11;
  const used = modern ? ledger.tx_set_operation_count
    : count(ledger.successful_transaction_count) && count(ledger.failed_transaction_count)
      ? ledger.successful_transaction_count + ledger.failed_transaction_count : null;
  if (!count(used)) return null;
  const percent = used / limit * 100;
  return { used, limit, percent, barValue: Math.min(100, percent), unit: modern ? "operations" : "transactions" };
}

type LedgerClose = Pick<Ledger, "sequence" | "closed_at">;

/** Seconds between adjacent closes with valid, increasing timestamps. */
export function ledgerCloseInterval(ledger: LedgerClose, previous?: LedgerClose): number | null {
  if (!previous || previous.sequence !== ledger.sequence - 1) return null;
  const seconds = (Date.parse(ledger.closed_at) - Date.parse(previous.closed_at)) / 1000;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export function ledgerCloseIntervals(ledgers: readonly Ledger[]): Map<number, number> {
  const bySequence = new Map(ledgers.map(ledger => [ledger.sequence, ledger]));
  const intervals = new Map<number, number>();
  for (const ledger of ledgers) {
    const seconds = ledgerCloseInterval(ledger, bySequence.get(ledger.sequence - 1));
    if (seconds !== null) intervals.set(ledger.sequence, seconds);
  }
  return intervals;
}

export function ledgerWindowStats(ledgers: readonly Ledger[]) {
  const intervals = [...ledgerCloseIntervals(ledgers).values()];
  const valid = ledgers.length > 0 && ledgers.every(ledger => count(ledger.successful_transaction_count) && count(ledger.failed_transaction_count));
  const successful = valid ? ledgers.reduce((sum, ledger) => sum + ledger.successful_transaction_count, 0) : null;
  const failed = valid ? ledgers.reduce((sum, ledger) => sum + ledger.failed_transaction_count, 0) : null;
  const total = successful !== null && failed !== null ? successful + failed : null;
  const transactions = count(total) ? total : null;
  return { successful: transactions !== null ? successful : null, failed: transactions !== null ? failed : null,
    transactions, successPercent: transactions ? successful! / transactions * 100 : null,
    intervalCount: intervals.length,
    averageCloseSeconds: intervals.length ? intervals.reduce((sum, seconds) => sum + seconds, 0) / intervals.length : null };
}

export function feeCapacityPercent(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value))) return null;
  const ratio = Number(value);
  return Number.isFinite(ratio) && ratio >= 0 && Number.isFinite(ratio * 100) ? ratio * 100 : null;
}
