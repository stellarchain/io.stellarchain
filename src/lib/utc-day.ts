export const UTC_DAY_MS = 86_400_000;

/** Calendar dates use an exact YYYY-MM-DD spelling at midnight UTC. */
export function parseUtcDay(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

export function validDay(value: unknown): value is string {
  return parseUtcDay(value) !== null;
}

/** Advance a known calendar day by a count of UTC days. */
export function dayOffset(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * UTC_DAY_MS).toISOString().slice(0, 10);
}

/** Preserve the month and day when subtracting years, clamping February 29. */
export function calendarYearsAgo(day: string, years: number): string {
  const date = new Date(day + "T00:00:00Z"), month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

/** Derive inclusive UTC calendar keys from a period with an exclusive end. */
export function utcPeriodDays(start: string, end: string) {
  return { from: dayOffset(start, 0), to: dayOffset(end, -1) };
}
