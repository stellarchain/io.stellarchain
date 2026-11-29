/** Read a provider count exactly, accepting safe numbers and unsigned digit strings. */
export function parseContractCount(value: unknown): bigint | null {
  if (typeof value === "number")
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  return typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : null;
}
