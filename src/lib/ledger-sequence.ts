// Stellar's LedgerHeader.ledgerSeq is a uint32. Sequence zero is not a ledger.
export const MAX_LEDGER_SEQUENCE = 0xffffffff;

export function isLedgerSequence(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_LEDGER_SEQUENCE;
}

/** Accept a decimal URL sequence, including established zero-padded aliases. */
export function parseLedgerSequence(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const sequence = Number(value);
  return isLedgerSequence(sequence) ? sequence : null;
}

/** Ledger queries and Search require the unpadded decimal spelling. */
export function parseCanonicalLedgerSequence(value: string | null): number | null {
  const sequence = value === null ? null : parseLedgerSequence(value);
  return sequence !== null && String(sequence) === value ? sequence : null;
}

/** Ledger cursors may encode the sequence directly or in the high 32 bits. */
export function ledgerSequenceFromPagingToken(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const plain = parseLedgerSequence(value);
  if (plain !== null) return plain;
  const digits = value.replace(/^0+/, "");
  if (!digits || digits.length > 20) return null;
  const order = BigInt(digits), shift = BigInt(32);
  const sequence = order >> shift;
  return (sequence << shift) === order && isLedgerSequence(Number(sequence)) ? Number(sequence) : null;
}
