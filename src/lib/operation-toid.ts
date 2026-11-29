const MAX_SIGNED_TOID = BigInt("9223372036854775807");
const LEDGER_SHIFT = BigInt(32);
const OPERATION_MASK = BigInt(4095);

function positionOf(id: bigint): number | null {
  return Number(id & OPERATION_MASK) || null;
}

/** Validate a signed operation TOID and return its unpadded decimal identity. */
export function parseOperationToid(text: string): { id: string; ledger: number; position: number } | null {
  if (!/^\d{1,19}$/.test(text)) return null;
  const id = BigInt(text);
  if (id > MAX_SIGNED_TOID) return null;
  const ledger = Number(id >> LEDGER_SHIFT), position = positionOf(id);
  return ledger > 0 && position !== null ? { id: id.toString(), ledger, position } : null;
}

/** Return the parent token only for a positive transaction application order. */
export function operationParentToken(toid: NonNullable<ReturnType<typeof parseOperationToid>>): string | null {
  const parent = BigInt(toid.id) - BigInt(toid.position);
  const ledgerPrefix = BigInt(toid.ledger) << LEDGER_SHIFT;
  return parent > ledgerPrefix ? parent.toString() : null;
}

/** Normalize a transaction TOID. Older opaque paging tokens prove no ordinal. */
export function parseTransactionToid(text: unknown): { id: string; ledger: number } | null {
  if (typeof text !== "string" || !/^\d{1,20}$/.test(text)) return null;
  const id = BigInt(text);
  const ledger = id >> LEDGER_SHIFT;
  return id <= MAX_SIGNED_TOID && ledger > BigInt(0) && positionOf(id) === null &&
    id > (ledger << LEDGER_SHIFT) ? { id: id.toString(), ledger: Number(ledger) } : null;
}

/** Verify the operation's parent token and its nonzero application order. */
export function operationPositionForTransaction(text: string, transactionId: string | null, ledger: number): number | undefined {
  const toid = parseOperationToid(text);
  if (!toid || toid.ledger !== ledger || transactionId === null) return undefined;
  return operationParentToken(toid) === transactionId ? toid.position : undefined;
}

/** Check the operation's ledger and any witnessed position in its parent. */
export function operationConflictsWithTransaction(text: string, parent: {
  ledger?: number;
  paging_token?: unknown;
  operation_count: number;
}): boolean {
  const op = parseOperationToid(text);
  const operationToken = op && operationParentToken(op);
  if (!op || !operationToken) return false;
  const parentToken = parseTransactionToid(parent.paging_token)?.id ?? null;
  return (parent.ledger !== undefined && op.ledger !== parent.ledger) ||
    (parentToken !== null && (operationToken !== parentToken || op.position > parent.operation_count));
}
