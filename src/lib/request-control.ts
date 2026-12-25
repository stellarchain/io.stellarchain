/** JSON cache window for the newest page of a live Orion collection. */
export const ORION_LIVE_HEAD_CACHE_MS = 2000;

/** Provider budget shared by the Orion JSON relay and its clients. */
export const ORION_UPSTREAM_JSON_TIMEOUT_MS = 20_000;

/** Deadline for an SSE handshake; never applied to the established event stream. */
export const ORION_UPSTREAM_SSE_HANDSHAKE_TIMEOUT_MS = 15_000;

export const ORION_READ_STARTED_AT_HEADER = "x-orion-read-started-at";

/** Larger delays must be scheduled in slices while preserving the deadline. */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

export function createSingleFlight() {
  const pending = new Map<string, Promise<unknown>>();
  return function request<T>(key: string, load: () => Promise<T>): Promise<T> {
    const existing = pending.get(key);
    if (existing) return existing as Promise<T>;
    const promise = load().finally(() => { pending.delete(key); });
    pending.set(key, promise);
    return promise;
  };
}

const WEEKDAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const IMF_FIXDATE = /^([A-Z][a-z]{2}), (\d{2}) ([A-Z][a-z]{2}) (\d{4}) (\d{2}:\d{2}:\d{2}) GMT$/;
const RFC850_DATE = /^([A-Z][a-z]{5,8}), (\d{2})-([A-Z][a-z]{2})-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/;
const ASCTIME_DATE = /^([A-Z][a-z]{2}) ([A-Z][a-z]{2}) (\d{2}| \d) (\d{2}:\d{2}:\d{2}) (\d{4})$/;

/** Parse the three HTTP-date formats from RFC 9110 in UTC. */
function httpDate(value: string, now: number): number {
  const commaDate = IMF_FIXDATE.exec(value) ?? RFC850_DATE.exec(value);
  const asctimeDate = commaDate ? null : ASCTIME_DATE.exec(value);
  const parts = commaDate?.slice(1) ?? (asctimeDate && [
    asctimeDate[1], asctimeDate[3], asctimeDate[2], asctimeDate[5], asctimeDate[4],
  ]);
  if (!parts) return NaN;
  const [weekday, dayText, monthText, yearText, time] = parts;
  const day = Number(dayText), month = MONTHS.indexOf(monthText);
  const [hour, minute, second] = time.split(":").map(Number);
  const leapSecond = second === 60;
  if (month < 0 || hour > 23 || minute > 59 || second > 60 || (leapSecond && (hour !== 23 || minute !== 59))) return NaN;

  let year = Number(yearText);
  if (yearText.length === 2) {
    // Choose the most recent matching year on or before the 50-year boundary.
    const cutoff = new Date(now);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() + 50);
    year += Math.floor(cutoff.getUTCFullYear() / 100) * 100;
    if (Date.UTC(year, month, day, hour, minute, second) > cutoff.getTime()) year -= 100;
  }

  if (year < 1900) return NaN;
  const timestamp = Date.UTC(year, month, day, hour, minute, Math.min(second, 59));
  const date = new Date(timestamp);
  if (date.getUTCDate() !== day) return NaN;
  const dayName = WEEKDAYS[date.getUTCDay()];
  if ((weekday.length === 3 ? dayName.slice(0, 3) : dayName) !== weekday) return NaN;
  return timestamp + (leapSecond ? 1000 : 0);
}

export function isTransientGatewayStatus(status: number | undefined): boolean {
  return status === 502 || status === 503 || status === 504;
}

export function retryDelay(attempt: number, status?: number, retryAfter?: string, now = Date.now()): number {
  if (status === 429 || isTransientGatewayStatus(status)) {
    const value = retryAfter?.replace(/^[ \t]+|[ \t]+$/g, "");
    if (value) {
      const delay = /^\d+$/.test(value) ? Number(value) * 1000 : httpDate(value, now) - now;
      const wait = Math.max(1000, delay);
      if (Number.isSafeInteger(delay) && Number.isSafeInteger(now + wait)) return wait;
    }
    if (status === 429) return 5000;
  }
  return Math.min(30000, 2000 * 2 ** attempt);
}
