const utcDate = (day: string) => new Date(day + "T00:00:00Z");

/** Shared UTC ticks and labels for the daily Activity and Value charts. */
export function accountHistoryAxis(dates: readonly string[] | undefined, fallbackLength: number) {
  const length = dates?.length ?? fallbackLength;
  const first = dates?.[0], last = dates?.at(-1);
  const ticks = dates?.filter((day, index) => {
    if (index === 0 || index === length - 1) return true;
    if (length <= 30) return index % 7 === 0;

    const date = utcDate(day);
    if (date.getUTCDate() !== 1) return false;
    if (length > 730) return date.getUTCMonth() === 0;
    return length <= 90 || date.getUTCMonth() % 2 === 0;
  });

  return {
    ticks,
    tickFormatter(day: string) {
      const options: Intl.DateTimeFormatOptions = { month: "short", timeZone: "UTC" };
      if (length > 730) options.year = "numeric";
      else if (length <= 90) options.day = "numeric";
      else if (day === first || day === last) options.year = "2-digit";
      return utcDate(String(day)).toLocaleDateString("en-GB", options);
    },
  };
}
