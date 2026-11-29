/** Read a provider count exactly, accepting safe numbers and unsigned digit strings. */
export function parseContractCount(value: unknown): bigint | null {
  if (typeof value === "number")
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  return typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : null;
}

const MAX_SAFE_COUNT = BigInt(Number.MAX_SAFE_INTEGER);

/** Project an exact provider count into a number only when it remains exact. */
export function parseSafeContractCount(value: unknown): number | null {
  const count = parseContractCount(value);
  return count !== null && count <= MAX_SAFE_COUNT ? Number(count) : null;
}
