import { isLedgerSequence, MAX_LEDGER_SEQUENCE } from "./ledger-sequence";

/**
 * Ledger and time conversion for the tools page. A ledger's close time is read
 * from the network; the ledger at a given time is found by interpolating
 * between ledgers already read, with a small bound on reads. No ledger number
 * or time shown as a result is computed without a read, except an estimate for
 * a future time, which callers must label as one.
 */

export interface LedgerPoint {
  sequence: number;
  /** Close time in milliseconds since the Unix epoch. */
  closedAt: number;
}
export type LedgerReader = (sequence: number) => Promise<LedgerPoint>;

/** At most this many ledger reads for one lookup, on top of the latest ledger. */
export const MAX_LEDGER_READS = 12;
/** Where the first guess starts, before any pair of ledgers gives a measured pace. */
const DEFAULT_MS_PER_LEDGER = 5500;
/**
 * The lowest ledger a search reads unless the source names its own first
 * ledger. The genesis ledger (1) carries no close time, so never below 2.
 */
export const FIRST_TIMED_LEDGER = 2;

export type LedgerAtResult =
  /** `ledger` was the network's latest ledger at the time: it closed at or before it, and `next` (when read) after it. */
  | { kind: "exact"; ledger: LedgerPoint; next: LedgerPoint | null; reads: number }
  /** The read bound ran out: the ledger at the time lies from `low` to `high`; `low` is the nearest read at or before it. */
  | { kind: "nearest"; low: LedgerPoint; high: LedgerPoint; reads: number }
  /** The time is at or after the latest ledger's close. */
  | { kind: "after-latest"; latest: LedgerPoint; reads: number }
  /** The time is earlier than `first`, the first ledger the source holds. */
  | { kind: "before-first"; first: LedgerPoint; reads: number };

/** The next ledger to read while narrowing `low` (at or before the target) and `high` (after it). */
export function nextProbe(low: LedgerPoint | null, high: LedgerPoint, target: number, msPerLedger: number, bisect = false, first = FIRST_TIMED_LEDGER): number {
  if (!low) {
    const back = Math.max(1, Math.ceil((high.closedAt - target) / Math.max(1, msPerLedger)));
    return Math.max(first, high.sequence - back);
  }
  const span = high.sequence - low.sequence;
  const fraction = bisect || high.closedAt <= low.closedAt ? 0.5 : (target - low.closedAt) / (high.closedAt - low.closedAt);
  const guess = low.sequence + Math.floor(fraction * span);
  return Math.min(high.sequence - 1, Math.max(low.sequence + 1, guess));
}

/**
 * The ledger that was the latest at `target`: the last one closed at or before
 * it. Close times strictly increase, so a ledger closed exactly at the target,
 * or adjacent ledgers on either side of it, settle the answer.
 */
export async function findLedgerAt(
  target: number,
  latest: LedgerPoint,
  read: LedgerReader,
  options: { maxReads?: number; /** The first ledger the source holds. */ first?: number; onRead?: (point: LedgerPoint, reads: number) => void } = {},
): Promise<LedgerAtResult> {
  const maxReads = options.maxReads ?? MAX_LEDGER_READS;
  const first = Math.max(FIRST_TIMED_LEDGER, options.first ?? FIRST_TIMED_LEDGER);
  let reads = 0;
  if (target >= latest.closedAt) return { kind: "after-latest", latest, reads };
  let low: LedgerPoint | null = null, high = latest;
  let pace = DEFAULT_MS_PER_LEDGER, misses = 0, bisect = false;
  const settled = (): LedgerAtResult | null => {
    if (low && (low.closedAt === target || high.sequence - low.sequence === 1)) {
      // A ledger without a close time (the epoch) is not an answer: the network starts at its successor.
      if (low.closedAt <= 0) return { kind: "before-first", first: high, reads };
      return { kind: "exact", ledger: low, next: high.sequence - low.sequence === 1 ? high : null, reads };
    }
    if (!low && high.sequence <= first) return { kind: "before-first", first: high, reads };
    return null;
  };
  while (reads < maxReads) {
    const done = settled();
    if (done) return done;
    // Each miss below the target reaches further back, so a wrong pace still finds a lower bound.
    const sequence = nextProbe(low, high, target, pace / (1 + misses), bisect, first);
    const width = low ? high.sequence - low.sequence : Infinity;
    const point = await read(sequence);
    reads++;
    options.onRead?.(point, reads);
    if (point.closedAt <= target) {
      low = point;
    } else {
      if (high.sequence > point.sequence && high.closedAt > point.closedAt) pace = (high.closedAt - point.closedAt) / (high.sequence - point.sequence);
      high = point;
      if (!low) misses++;
    }
    // Interpolation that barely narrowed the range gives way to halving it.
    bisect = low !== null && high.sequence - low.sequence > width / 2;
  }
  return settled() ?? (low ? { kind: "nearest", low, high, reads } : { kind: "before-first", first: high, reads });
}

/** A ledger sequence a future time would fall near, at the pace between two read ledgers. An estimate. */
export function estimateLedgerAt(target: number, latest: LedgerPoint, earlier: LedgerPoint): { sequence: number; secondsPerLedger: number } | null {
  const ledgers = latest.sequence - earlier.sequence, elapsed = latest.closedAt - earlier.closedAt;
  if (ledgers <= 0 || elapsed <= 0 || target < latest.closedAt) return null;
  const pace = elapsed / ledgers;
  return { sequence: latest.sequence + Math.round((target - latest.closedAt) / pace), secondsPerLedger: pace / 1000 };
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** A ledger sequence as typed: digits, with an optional `#` and thousands separators. */
export function parseLedgerInput(text: string): Parsed<number> {
  const digits = text.trim().replace(/^#/, "").replace(/[,_\s]/g, "");
  if (!digits) return { ok: false, error: "Enter a ledger sequence, for example 50000000." };
  if (!/^\d{1,10}$/.test(digits)) return { ok: false, error: "A ledger sequence is a whole number." };
  const value = Number(digits);
  if (!isLedgerSequence(value)) return { ok: false, error: `Ledger sequences run from 1 to ${MAX_LEDGER_SEQUENCE}.` };
  return { ok: true, value };
}

const TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?\s*(Z|UTC|[+-]\d{2}:?\d{2})?$/i;
const MAX_TIME = Date.UTC(9999, 11, 31, 23, 59, 59);

/**
 * A moment as typed: an ISO date or date-time (UTC unless a zone is given), or
 * a Unix timestamp in seconds or milliseconds.
 */
export function parseTimeInput(text: string): Parsed<number> {
  const value = text.trim();
  const example = "Enter a date and time, for example 2024-02-20 17:00 (UTC) or a Unix timestamp.";
  if (!value) return { ok: false, error: example };
  if (/^\d{9,10}$/.test(value)) return { ok: true, value: Number(value) * 1000 };
  if (/^\d{12,13}$/.test(value)) return { ok: true, value: Number(value) };
  const match = TIME.exec(value);
  if (!match) return { ok: false, error: "This date could not be read. " + example };
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map((part) => Number(part ?? 0));
  const millisecond = Number((match[7] ?? "0").padEnd(3, "0"));
  const local = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const check = new Date(local);
  if (Number.isNaN(local) || check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || check.getUTCHours() !== hour || check.getUTCMinutes() !== minute || check.getUTCSeconds() !== second)
    return { ok: false, error: "This is not a real date or time (check the month, day, hour and minute)." };
  const zone = match[8];
  let offset = 0;
  if (zone && !/^(?:Z|UTC)$/i.test(zone)) {
    const zoneHours = Number(zone.slice(1, 3)), zoneMinutes = Number(zone.slice(-2));
    if (zoneHours > 14 || zoneMinutes > 59) return { ok: false, error: "This time zone offset is not valid." };
    offset = (zone[0] === "-" ? -1 : 1) * (zoneHours * 60 + zoneMinutes) * 60000;
  }
  const result = local - offset;
  if (result < 0 || result > MAX_TIME) return { ok: false, error: "This date is out of range. The Stellar network starts in 2015." };
  return { ok: true, value: result };
}

/** ISO form for lookup URLs, preserving milliseconds when supplied. */
export function ledgerTimeIso(ms: number): string {
  return new Date(ms).toISOString().replace(/\.000Z$/, "Z");
}

/** `2024-02-20 17:00:05.838 UTC`: the recorded close time in UTC. */
export function formatUtc(ms: number): string {
  return ledgerTimeIso(ms).replace("T", " ").replace(/Z$/, " UTC");
}

/** The span between two moments in words: `3 days 4 hours`, `12 seconds`. */
export function formatSpan(ms: number): string {
  const seconds = Math.round(Math.abs(ms) / 1000);
  const units: [number, string][] = [[86400 * 365, "year"], [86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]];
  const parts: string[] = [];
  let rest = seconds;
  for (const [size, name] of units) {
    const count = Math.floor(rest / size);
    if (!count) continue;
    parts.push(`${count.toLocaleString("en-US")} ${name}${count === 1 ? "" : "s"}`);
    rest -= count * size;
    if (parts.length === 2) break;
  }
  return parts.length ? parts.join(" ") : "0 seconds";
}
