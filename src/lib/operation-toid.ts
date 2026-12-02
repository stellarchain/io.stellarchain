const MAX_SIGNED_TOID = BigInt("9223372036854775807");
const MAX_OPERATION_ID = BigInt("18446744073709551615");
const LEDGER_SHIFT = BigInt(32);
const OPERATION_MASK = BigInt(4095);

function positionOf(id: bigint): number | null {
  return Number(id & OPERATION_MASK) || null;
}

/** Compare public decimal identifiers without assuming all records expose a modern signed TOID. */
export function operationDetailId(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const id = value.replace(/^0+/, "");
  return id && id.length <= 20 && BigInt(id) <= MAX_OPERATION_ID ? id : null;
}

/** Validate a signed operation TOID and return its unpadded decimal identity. */
export function parseOperationToid(text: string): { id: string; ledger: number; position: number } | null {
  if (!/^\d{1,19}$/.test(text)) return null;
  const id = BigInt(text);
  if (id > MAX_SIGNED_TOID) return null;
  const ledger = Number(id >> LEDGER_SHIFT), position = positionOf(id);
  return ledger > 0 && position !== null ? { id: id.toString(), ledger, position } : null;
}

/** Horizon's operation TOID and within-operation effect index stay exact. */
export function effectIdentity(value: string) {
  const match = /^(\d{1,19})-(\d{1,10})$/.exec(value);
  if (!match) return null;
  const toid = parseOperationToid(match[1]), index = BigInt(match[2]);
  if (!toid || index < BigInt("1") || index > BigInt("2147483647")) return null;
  return { id: toid.id.padStart(19, "0") + "-" + String(index).padStart(10, "0"), operation: toid.id, index: String(index), ledger: toid.ledger, cursor: `${toid.id}-${index}` };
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
