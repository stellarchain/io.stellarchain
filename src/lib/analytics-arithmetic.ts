/** Sum validated integer strings, preserving any missing count. */
export function sumExactCounts(values: readonly (string | null | undefined)[]): string | null {
  return values.some(value => value == null)
    ? null
    : values.reduce((total, value) => total + BigInt(value!), BigInt(0)).toString();
}

/** Render a validated count per covered hour, truncated to six decimal places. */
export function coveredHourMean(value: string | null, hours: number): string | null {
  if (value === null || !hours) return null;
  const scaled = (BigInt(value) * BigInt(1000000)) / BigInt(hours);
  return scaled.toString().padStart(7, "0").replace(/(\d{6})$/, ".$1");
}
