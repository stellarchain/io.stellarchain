import { StrKey } from "./strkey";
import { dayOffset, UTC_DAY_MS, validDay } from "./utc-day";
import { SOROBAN_MAINNET_START } from "./contract-directory";
import { IS_MAINNET } from "./orion-origin.mjs";
import type { Collection } from "./explorer-discovery";
import type { Coverage } from "./contract-rankings";
import { recordedChainTime, sameRecordedChainTime } from "./recorded-chain-time";
import { parseSafeContractCount } from "./contract-count";
import { sumUnsignedDecimals } from "./unsigned-decimal";

const BOUNDED_DAYS = ["7", "30", "90", "365"] as const;
export type AnalyticsDays = (typeof BOUNDED_DAYS)[number] | "all";
export const ANALYTICS_DAYS: readonly AnalyticsDays[] = IS_MAINNET ? [...BOUNDED_DAYS, "all"] : BOUNDED_DAYS;
export const analyticsLabel = (d: AnalyticsDays) =>
  d === "all" ? "All" : d === "365" ? "1Y" : d + "D";

export function analyticsDays(value: string | null): AnalyticsDays {
  return (ANALYTICS_DAYS as readonly string[]).includes(value ?? "")
    ? (value as AnalyticsDays)
    : "30";
}

/**
 * UTC day range ending today (the open, provisional bucket) inclusive. `all`
 * starts at Soroban's mainnet launch, before which no contract could run.
 */
export function analyticsRange(now: number, days: AnalyticsDays | number) {
  if (!Number.isFinite(now) || now <= 0 || (!IS_MAINNET && days === "all")) return null;
  const to = new Date(now).toISOString().slice(0, 10);
  return {
    from: days === "all" ? SOROBAN_MAINNET_START : dayOffset(to, -(Number(days) - 1)),
    to,
  };
}

export type ContractDailyRange = NonNullable<ReturnType<typeof analyticsRange>>;

/** The API serves at most 366 daily buckets per request. */
export const MAX_DAYS_PER_REQUEST = 366;
export function dayChunks(range: { from: string; to: string }) {
  const chunks: { from: string; to: string }[] = [];
  for (let from = range.from; from <= range.to; ) {
    const end = dayOffset(from, MAX_DAYS_PER_REQUEST - 1);
    const to = end < range.to ? end : range.to;
    chunks.push({ from, to });
    from = dayOffset(to, 1);
  }
  return chunks;
}

/** Drop days before the first call, so "All" begins at real activity. */
export function trimLeadingIdle<T extends { calls: number | null }>(days: T[]) {
  const first = days.findIndex((d) => (d.calls ?? 0) > 0);
  return first <= 0 ? days : days.slice(first);
}

const query = (range: { from: string; to: string }, extra = {}) =>
  new URLSearchParams({ resolution: "day", ...range, ...extra }).toString();
export const contractStatisticsPath = (
  id: string,
  range: { from: string; to: string },
) => `/contracts/${id}/statistics?${query(range)}`;
export const contractFeesPath = (
  id: string,
  range: { from: string; to: string },
) => `/contracts/${id}/fees?${query(range)}`;
export const contractCohortsPath = (id: string, range?: { from: string; to: string }) =>
  `/contracts/${id}/cohorts?` + new URLSearchParams({ interval: "week", periods: range ? "156" : "12", ...range });

export function contractDailyRequest(url: URL) {
  const [, collection, id, series, extra] = url.pathname.split("/");
  const params = url.searchParams;
  if (collection !== "contracts" || (series !== "statistics" && series !== "fees") ||
    extra !== undefined || !StrKey.isValidContract(id) || params.size !== 3 || params.get("resolution") !== "day") return null;
  const from = params.get("from"), to = params.get("to");
  if (!validDay(from) || !validDay(to) || from > to || to > dayOffset(from, MAX_DAYS_PER_REQUEST - 1)) return null;
  return { id, range: { from, to } };
}

const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined;
const invalidDailyHistory = "Daily contract history could not be verified for this UTC period.";

function matchesDailyBoundary(value: unknown, day: string) {
  const midnight = `${day}T00:00:00Z`;
  if (value === undefined || value === day || value === midnight) return true;
  const time = recordedChainTime.safeParse(value);
  return time.success && sameRecordedChainTime(time.data, midnight);
}

/** Admit only unique days inside the requested chunk, allowing sparse and older responses. */
export function parseContractDailyRecords<T extends { date: string }>(value: unknown, id: string, range: ContractDailyRange): T[] {
  const page = object(value);
  const records = object(page?._embedded)?.records;
  const reported = object(page?.range);
  if (!page || !Array.isArray(records) ||
    (page.contract_id !== undefined && page.contract_id !== id) ||
    (page.resolution !== undefined && page.resolution !== "day") ||
    (page.range !== undefined && (!reported || !matchesDailyBoundary(reported.from, range.from) ||
      !matchesDailyBoundary(reported.to, dayOffset(range.to, 1))))) throw Error(invalidDailyHistory);

  const dates = new Set<string>();
  for (const value of records) {
    const row = object(value);
    const date = row?.date;
    if (!row || !validDay(date) || date < range.from || date > range.to || dates.has(date) ||
      (row.contract_id !== undefined && row.contract_id !== id)) throw Error(invalidDailyHistory);
    dates.add(date);
  }
  return records as T[];
}

const unsignedDecimal = /^\d+(?:\.\d+)?$/;

/** Project a measured percentile into a chart coordinate. */
function resourceMedian(value: unknown): number | null {
  const n = typeof value === "string" && unsignedDecimal.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

type Percentiles = { p50?: number | string; p95?: number | string };
export interface StatisticsRecord {
  date: string;
  invocations?: number | string;
  failed_invocations?: number | string;
  unique_callers?: number | string;
  instructions?: Percentiles;
  read_bytes?: Percentiles;
  write_bytes?: Percentiles;
  complete?: boolean;
  coverage_reason?: string | null;
}
export interface ContractDay {
  date: string;
  calls: number | null;
  failed: number | null;
  callers: number | null;
  instructions: number | null;
  read_bytes: number | null;
  write_bytes: number | null;
  complete: boolean;
  coverageReason: string | null;
}

export function contractBucketStatusLabel(complete: boolean, reason?: string | null): string | null {
  if (complete) return null;
  if (!reason || reason === "provisional_open_bucket") return "provisional";
  if (reason === "historical_invocation_backfill_incomplete" || reason === "historical_soroban_fee_backfill_incomplete") {
    return "partial (unindexed history)";
  }
  if (reason === "recent_invocation_retention_cap") {
    return "partial (retention window)";
  }
  return "partial";
}

/**
 * A day with calls cannot have zero callers or a zero median resource use, so
 * zeros on such days mean "not indexed" and become null (a chart gap), never 0.
 */
export function parseContractDays(records: StatisticsRecord[]): ContractDay[] {
  return records
    .filter((r) => validDay(r.date))
    .map((r) => {
      const calls = parseSafeContractCount(r.invocations);
      const failed = parseSafeContractCount(r.failed_invocations);
      const callers = parseSafeContractCount(r.unique_callers);
      const active = calls !== null && calls > 0;
      return {
        date: r.date,
        calls,
        failed: failed !== null && calls !== null && failed <= calls ? failed : null,
        callers: (active && callers === 0) || (callers !== null && calls !== null && callers > calls) ? null : callers,
        instructions: active ? resourceMedian(r.instructions?.p50) : null,
        read_bytes: active ? resourceMedian(r.read_bytes?.p50) : null,
        write_bytes: active ? resourceMedian(r.write_bytes?.p50) : null,
        complete: r.complete === true,
        coverageReason: typeof r.coverage_reason === "string" && r.coverage_reason.trim() ? r.coverage_reason.trim() : null,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The `size` consecutive UTC days ending on `end`, oldest first; null unless
 * every one is a completed day with the value. Days are matched by date, not by
 * position: a day the source omits or still has open is a gap, and a run with a
 * gap is not a period.
 */
function completedRun(byDate: ReadonlyMap<string, ContractDay>, end: string, size: number, read: (day: ContractDay) => number | null): number[] | null {
  const values: number[] = [];
  for (let back = size - 1; back >= 0; back--) {
    const day = byDate.get(dayOffset(end, -back));
    const value = day?.complete ? read(day) : null;
    if (value === null || value === undefined) return null;
    values.push(value);
  }
  return values;
}
function latestCompletedDay(days: readonly ContractDay[], read: (day: ContractDay) => number | null): string | null {
  return days.reduce<string | null>((latest, day) => (day.complete && read(day) !== null && (latest === null || day.date > latest) ? day.date : latest), null);
}
const callsOf = (day: ContractDay) => day.calls,
  callersOf = (day: ContractDay) => day.callers;

/**
 * Week on week: calls in the latest seven completed UTC days against the seven
 * dates before them, in percent. Null when either week has a missing or open
 * day, or the earlier week has no calls.
 */
export function contractWeekOnWeek(days: readonly ContractDay[]): number | null {
  const end = latestCompletedDay(days, callsOf);
  if (end === null) return null;
  const byDate = new Map(days.map((day) => [day.date, day]));
  const last = completedRun(byDate, end, 7, callsOf),
    before = completedRun(byDate, dayOffset(end, -7), 7, callsOf);
  if (!last || !before) return null;
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  return sum(before) > 0 ? ((sum(last) - sum(before)) / sum(before)) * 100 : null;
}

/**
 * The latest completed UTC day with a caller count, and its change in percent
 * on the calendar day before. No change when that day is missing, open,
 * uncounted or had no callers.
 */
export function contractCallerDayChange(days: readonly ContractDay[]): { latest: ContractDay | null; change: number | null } {
  const end = latestCompletedDay(days, callersOf);
  if (end === null) return { latest: null, change: null };
  const byDate = new Map(days.map((day) => [day.date, day]));
  const pair = completedRun(byDate, end, 2, callersOf);
  return { latest: byDate.get(end)!, change: pair && pair[0] > 0 ? ((pair[1] - pair[0]) / pair[0]) * 100 : null };
}

export interface FeeRecord {
  date: string;
  inclusion_fee?: string;
  compute_fee?: string;
  ledger_read_write_fee?: string;
  rent_fee?: string;
  events_return_fee?: string;
  bandwidth_fee?: string;
  refunded?: string;
  net_charged?: string;
  complete?: boolean;
  reason?: string | null;
}
export interface FeeDay {
  date: string;
  compute: number | null;
  ledger: number | null;
  rent: number | null;
  other: number | null;
  refunded: number | null;
  net: number | null;
  complete: boolean;
  coverageReason: string | null;
  exact: Record<"compute" | "ledger" | "rent" | "other" | "refunded" | "net", string | null>;
}

/** Exact nonnegative XLM sums; a missing contributing field stays unavailable. */
export function sumFeeAmounts(values: (string | null | undefined)[]): string | null {
  if (!values.every((value): value is string => typeof value === "string" && value.length <= 100 && unsignedDecimal.test(value))) return null;
  const total = sumUnsignedDecimals(values);
  return total?.includes(".") ? total.replace(/0+$/, "").replace(/\.$/, "") : total;
}

/** Fee components in XLM. An all-zero day is unindexed: Soroban calls always pay. */
export function parseFeeDays(records: FeeRecord[]): FeeDay[] {
  return records
    .filter((r) => validDay(r.date))
    .map((r) => {
      const exact = {
        compute: sumFeeAmounts([r.compute_fee]), ledger: sumFeeAmounts([r.ledger_read_write_fee]),
        rent: sumFeeAmounts([r.rent_fee]), other: sumFeeAmounts([r.inclusion_fee, r.events_return_fee, r.bandwidth_fee]),
        refunded: sumFeeAmounts([r.refunded]), net: sumFeeAmounts([r.net_charged]),
      };
      const known = Object.values(exact).some(value => value !== null && value !== "0");
      const plot = (value: string | null) => known && value !== null ? Number(value) : null;
      return {
        date: r.date,
        compute: plot(exact.compute),
        ledger: plot(exact.ledger),
        rent: plot(exact.rent),
        other: plot(exact.other),
        refunded: plot(exact.refunded),
        net: plot(exact.net),
        complete: r.complete === true,
        coverageReason: typeof r.reason === "string" && r.reason.trim() ? r.reason.trim() : null,
        exact: known ? exact : { compute: null, ledger: null, rent: null, other: null, refunded: null, net: null },
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface CohortRecord {
  cohort_start: string;
  new_callers?: number | string;
  returns?: { week: number; accounts: number | string | null; complete?: boolean }[];
  returned?: (number | null)[];
  complete?: boolean[];
}
export interface Cohort {
  start: string;
  accounts: number | null;
  /** Weeks after the cohort week (1-based); null when not reached or unknown. */
  weeks: { week: number; returned: number | null; complete: boolean }[];
}

/** Include a reached return week even when its historical count is missing. */
export function cohortReachedWeeks(start: string, through: string): number {
  const elapsed = Date.parse(through) + UTC_DAY_MS - 1 - Date.parse(start);
  return Number.isFinite(elapsed) ? Math.max(0, Math.floor(elapsed / (7 * UTC_DAY_MS))) : 0;
}

// Distinguish a missing measurement from a conflict that later observations cannot resolve.
type CohortCount = number | null | undefined;
type CohortObservations = {
  accounts: CohortCount;
  returns: Cohort["weeks"];
};
function reconcileCohortCount(previous: CohortCount, reported: number | null): CohortCount {
  if (reported === null) return previous;
  return previous === undefined || previous === reported ? reported : null;
}

function reconcileCohortWeeks(observations: Cohort["weeks"], accounts: number | null): Cohort["weeks"] {
  const weeks = new Map<number, { returned: CohortCount; complete: boolean }>();
  for (const observation of observations) {
    const { week, returned, complete } = observation;
    const count = accounts !== null && returned !== null && returned <= accounts ? returned : null;
    const previous = weeks.get(week);
    const measured = previous?.returned !== undefined;
    if (count === null && measured) continue;
    // A measured return supersedes completion flags from unmeasured placeholders.
    const previousComplete = count !== null && !measured ? true : previous?.complete ?? true;
    weeks.set(week, {
      returned: reconcileCohortCount(previous?.returned, count),
      complete: previousComplete && complete,
    });
  }
  return Array.from(weeks, ([week, observation]) => ({
    week, returned: observation.returned ?? null, complete: observation.complete,
  })).sort((a, b) => a.week - b.week);
}

/**
 * The API reports week 0 (the cohort's own week, always 100%) first. Only the
 * following weeks say whether accounts came back. A cohort with no new
 * callers under incomplete coverage is unindexed, not empty.
 */
export function parseCohorts(
  records: CohortRecord[],
  coverageComplete: boolean,
): Cohort[] {
  const cohorts = new Map<string, CohortObservations>();
  for (const row of records) {
    if (!validDay(row?.cohort_start)) continue;
    const start = row.cohort_start;
    const count = parseSafeContractCount(row.new_callers);
    const unindexed = count === 0 && !coverageComplete;
    const cohort: CohortObservations = cohorts.get(start) ?? { accounts: undefined, returns: [] };
    cohort.accounts = reconcileCohortCount(cohort.accounts, unindexed ? null : count);
    cohorts.set(start, cohort);

    const returns = row.returns ?? (row.returned ?? []).map((value, week) => ({
      week, accounts: value, complete: row.complete?.[week] ?? false,
    }));
    for (const entry of returns) {
      if (!Number.isSafeInteger(entry?.week) || entry.week < 1) continue;
      cohort.returns.push({
        week: entry.week,
        returned: unindexed ? null : parseSafeContractCount(entry.accounts),
        complete: entry.complete === true,
      });
    }
  }

  return Array.from(cohorts, ([start, cohort]) => {
    const accounts = cohort.accounts ?? null;
    return { start, accounts, weeks: reconcileCohortWeeks(cohort.returns, accounts) };
  }).sort((a, b) => a.start.localeCompare(b.start));
}

export type CohortCollection = Collection<CohortRecord> & {
  coverage?: Coverage;
};
