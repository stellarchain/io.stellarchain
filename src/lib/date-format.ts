/** A UTC calendar label such as "25 Nov" or "25 Nov 2026". */
export function formatUtcDay(value: string | number | Date, year = false): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}
