/** Compare plain unsigned decimal strings without rounding through a number. */
export function compareUnsignedDecimals(left: string, right: string): number {
  const [leftWhole, leftFraction = ""] = left.split(".");
  const [rightWhole, rightFraction = ""] = right.split(".");
  const a = leftWhole.replace(/^0+/, ""), b = rightWhole.replace(/^0+/, "");
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  if (a !== b) return a < b ? -1 : 1;

  const scale = Math.max(leftFraction.length, rightFraction.length);
  const paddedLeft = leftFraction.padEnd(scale, "0"), paddedRight = rightFraction.padEnd(scale, "0");
  return paddedLeft === paddedRight ? 0 : paddedLeft < paddedRight ? -1 : 1;
}

function decimalParts(value: string, scale: number): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(scale, "0"));
}

/** Sum plain unsigned decimal strings at the greatest supplied precision. */
export function sumUnsignedDecimals(values: (string | null)[]): string | null {
  if (!values.length || values.some(value => value === null)) return null;
  const known = values as string[], scale = Math.max(...known.map(value => value.split(".")[1]?.length ?? 0));
  const digits = known.reduce((sum, value) => sum + decimalParts(value, scale), BigInt(0)).toString().padStart(scale + 1, "0");
  return scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits;
}
