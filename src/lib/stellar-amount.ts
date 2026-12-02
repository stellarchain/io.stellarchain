/** The number of atomic units in one whole Stellar ledger unit. */
export const STROOPS_PER_UNIT = BigInt(10_000_000);
const ZERO = BigInt(0);
const MAX_CLASSIC_LEDGER_UNITS = BigInt("9223372036854775807");
const MAX_CLASSIC_DECIMAL_LENGTH = MAX_CLASSIC_LEDGER_UNITS.toString().length + 1;

/** The plain unsigned decimal grammar for Stellar ledger amounts. */
export const UNSIGNED_STELLAR_AMOUNT = /^(\d+)(?:\.(\d{1,7}))?$/;

export function isUnsignedStellarAmount(value: unknown): value is string {
  return typeof value === "string" && UNSIGNED_STELLAR_AMOUNT.test(value);
}

/** Convert a plain unsigned decimal to exact atomic units. */
export function parseUnsignedStellarAmount(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const match = UNSIGNED_STELLAR_AMOUNT.exec(value);
  return match
    ? BigInt(match[1]) * STROOPS_PER_UNIT + BigInt((match[2] ?? "").padEnd(7, "0"))
    : null;
}

/** Convert a single nonnegative Classic ledger amount, which is stored as signed int64. */
export function parseClassicLedgerAmount(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const decimal = value.replace(/^0+(?=\d)/, "");
  if (decimal.length > MAX_CLASSIC_DECIMAL_LENGTH) return null;
  const units = parseUnsignedStellarAmount(decimal);
  return units !== null && units <= MAX_CLASSIC_LEDGER_UNITS ? units : null;
}

export function isClassicLedgerAmount(value: unknown): value is string {
  return parseClassicLedgerAmount(value) !== null;
}

/** Convert a plain signed decimal to exact atomic units. */
export function parseStellarAmount(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const negative = value.startsWith("-");
  const magnitude = parseUnsignedStellarAmount(negative ? value.slice(1) : value);
  return magnitude !== null && negative ? -magnitude : magnitude;
}

/** Format an atomic quantity with its exact seven decimal places. */
export function formatStellarAmount(units: bigint): string {
  const negative = units < ZERO;
  const magnitude = negative ? -units : units;
  const digits = magnitude.toString().padStart(8, "0");
  return `${negative ? "-" : ""}${digits.slice(0, -7)}.${digits.slice(-7)}`;
}
