import { recordedChainTime } from "./recorded-chain-time";
import { parseUnsignedStellarAmount } from "./stellar-amount";

interface LedgerCloseRecord {
  sequence: number;
  closed_at: string;
  hash?: unknown;
  total_coins?: unknown;
}

// LedgerHeader.totalCoins is a signed 64-bit number of stroops.
const MAX_TOTAL_COINS = BigInt("9223372036854775807");

const sequenceNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const validLedgerHash = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);

export function ledgerDetailSequence(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const sequence = Number(value);
  return sequenceNumber(sequence) ? sequence : null;
}

export function isLedgerCloseRecord(value: unknown, sequence: number): value is LedgerCloseRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return record.sequence === sequence && sequenceNumber(sequence) &&
    recordedChainTime.safeParse(record.closed_at).success &&
    matchesPagingToken(record.paging_token, sequence);
}

function matchesPagingToken(value: unknown, sequence: number): boolean {
  if (value === undefined) return true;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return false;
  const token = value.replace(/^0+/, "");
  return token === String(sequence) || token === String(BigInt(sequence) << BigInt(32));
}

export function isLedgerDetailRecord(value: unknown, sequence: number): boolean {
  if (!isLedgerCloseRecord(value, sequence)) return false;
  const record = value as LedgerCloseRecord & Record<string, unknown>;
  return validLedgerHash(record.hash) &&
    count(record.successful_transaction_count) && count(record.failed_transaction_count) &&
    count(record.operation_count) && count(record.base_fee_in_stroops) &&
    count(record.base_reserve_in_stroops) && count(record.protocol_version);
}

/** A preview can use a verified close before all ledger detail is available. */
export function parseLedgerPreview(value: unknown, requested: string) {
  const sequence = ledgerDetailSequence(requested);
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
