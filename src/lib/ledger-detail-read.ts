import { isLedgerSequence, ledgerSequenceFromPagingToken, parseLedgerSequence } from "./ledger-sequence";
import { recordedChainTime } from "./recorded-chain-time";
import { parseUnsignedStellarAmount } from "./stellar-amount";
import type { Ledger } from "./stellar-model";

interface LedgerCloseRecord {
  sequence: number;
  closed_at: string;
  hash?: unknown;
  total_coins?: unknown;
}

// LedgerHeader.totalCoins is a signed 64-bit number of stroops.
const MAX_TOTAL_COINS = BigInt("9223372036854775807");

const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const validLedgerHash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);

export function isLedgerCloseRecord(value: unknown, sequence: number): value is LedgerCloseRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return record.sequence === sequence && isLedgerSequence(sequence) &&
    recordedChainTime.safeParse(record.closed_at).success &&
    (record.paging_token === undefined || ledgerSequenceFromPagingToken(record.paging_token) === sequence);
}

type LedgerRecordEvidence = LedgerCloseRecord & Pick<Ledger, "hash" | "successful_transaction_count" |
  "failed_transaction_count" | "operation_count" | "base_fee_in_stroops" | "base_reserve_in_stroops" | "protocol_version">;

export function isLedgerRecordEvidence(value: unknown, sequence: number): value is LedgerRecordEvidence {
  if (!isLedgerCloseRecord(value, sequence)) return false;
  const record = value as LedgerCloseRecord & Record<string, unknown>;
  return validLedgerHash(record.hash) &&
    count(record.successful_transaction_count) && count(record.failed_transaction_count) &&
    Number.isSafeInteger(record.successful_transaction_count + record.failed_transaction_count) &&
    count(record.operation_count) && count(record.base_fee_in_stroops) &&
    (record.base_reserve_in_stroops === undefined || count(record.base_reserve_in_stroops)) &&
    count(record.protocol_version);
}

export function isLedgerDetailRecord(value: unknown, sequence: number): value is LedgerRecordEvidence & { base_reserve_in_stroops: number } {
  return isLedgerRecordEvidence(value, sequence) && value.base_reserve_in_stroops !== undefined;
}

/** A preview can use a verified close before all ledger detail is available. */
export function parseLedgerPreview(value: unknown, requested: string) {
  const sequence = parseLedgerSequence(requested);
  if (sequence === null || !isLedgerCloseRecord(value, sequence))
    throw Error("The source did not return a valid close for this ledger. Please try again.");
  return {
    sequence,
    closed_at: value.closed_at,
    hash: validLedgerHash(value.hash) ? value.hash : null,
  };
}

export function ledgerTotalCoins(value: unknown, sequence: number): bigint | null {
  if (!isLedgerCloseRecord(value, sequence)) return null;
  const amount = value.total_coins;
  if (typeof amount !== "string" || amount.length > 40) return null;
  const units = parseUnsignedStellarAmount(amount);
  return units !== null && units > BigInt(0) && units <= MAX_TOTAL_COINS ? units : null;
}
