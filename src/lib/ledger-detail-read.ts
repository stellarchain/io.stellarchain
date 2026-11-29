import { recordedChainTime } from "./recorded-chain-time";

interface LedgerCloseRecord {
  sequence: number;
  closed_at: string;
}

const sequenceNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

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
  return typeof record.hash === "string" && /^[a-f0-9]{64}$/i.test(record.hash) &&
    count(record.successful_transaction_count) && count(record.failed_transaction_count) &&
    count(record.operation_count) && count(record.base_fee_in_stroops) &&
    count(record.base_reserve_in_stroops) && count(record.protocol_version);
}
