const MAX_SIGNED_TOID = BigInt("9223372036854775807");
const LEDGER_SHIFT = BigInt(32);
const OPERATION_MASK = BigInt(4095);

function positionOf(id: bigint): number | null {
  return Number(id & OPERATION_MASK) || null;
}

/** Read the position in a numeric operation ID for display, including legacy IDs. */
export function operationPosition(id: string): number | null {
  return /^\d+$/.test(id) ? positionOf(BigInt(id)) : null;
}

/** Validate a signed operation TOID and return its unpadded decimal identity. */
export function parseOperationToid(text: string): { id: string; ledger: number; position: number } | null {
  if (!/^\d{1,19}$/.test(text)) return null;
  const id = BigInt(text);
  if (id > MAX_SIGNED_TOID) return null;
  const ledger = Number(id >> LEDGER_SHIFT), position = positionOf(id);
  return ledger > 0 && position !== null ? { id: id.toString(), ledger, position } : null;
}
