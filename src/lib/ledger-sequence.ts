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
