import { dayOffset } from "./analytics-model";
import { SOROBAN_MAINNET_START } from "./contract-directory";
import type { Collection } from "./explorer-discovery";
import type { Coverage } from "./contract-rankings";

export const ANALYTICS_DAYS = ["7", "30", "90", "365", "all"] as const;
export type AnalyticsDays = (typeof ANALYTICS_DAYS)[number];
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
  if (!Number.isFinite(now) || now <= 0) return null;
  const to = new Date(now).toISOString().slice(0, 10);
  return {
    from: days === "all" ? SOROBAN_MAINNET_START : dayOffset(to, -(Number(days) - 1)),
    to,
  };
}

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

const num = (value: unknown): number | null => {
  if (typeof value === "string" && value.trim() === "") return null;
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
};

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
}

/**
 * A day with calls cannot have zero callers or a zero median resource use, so
 * zeros on such days mean "not indexed" and become null (a chart gap), never 0.
 */
export function parseContractDays(records: StatisticsRecord[]): ContractDay[] {
  return records
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? ""))
    .map((r) => {
      const calls = num(r.invocations),
        failed = num(r.failed_invocations);
      const active = calls !== null && calls > 0;
      const measured = (value: unknown) => {
        const n = num(value);
        return n === null || (active && n === 0) ? null : n;
      };
      return {
        date: r.date,
        calls,
        failed: failed !== null && calls !== null && failed <= calls ? failed : null,
        callers: (() => {
          const n = measured(r.unique_callers);
          return n !== null && calls !== null && n > calls ? null : n;
        })(),
        instructions: active ? measured(r.instructions?.p50) : null,
        read_bytes: active ? measured(r.read_bytes?.p50) : null,
        write_bytes: active ? measured(r.write_bytes?.p50) : null,
        complete: r.complete === true,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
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
  exact: Record<"compute" | "ledger" | "rent" | "other" | "refunded" | "net", string | null>;
}

/** Exact nonnegative XLM sums; a missing contributing field stays unavailable. */
export function sumFeeAmounts(values: (string | null | undefined)[]): string | null {
  if (!values.length || !values.every((value): value is string => typeof value === "string" && value.length <= 100 && /^\d+(?:\.\d+)?$/.test(value))) return null;
  const parts = values.map(value => value.split("."));
  const scale = Math.max(...parts.map(([, fraction = ""]) => fraction.length));
  const total = parts.reduce((sum, [whole, fraction = ""]) => sum + BigInt(whole + fraction.padEnd(scale, "0")), BigInt(0));
  if (!scale) return String(total);
  const digits = String(total).padStart(scale + 1, "0"), fraction = digits.slice(-scale).replace(/0+$/, "");
  return digits.slice(0, -scale) + (fraction ? "." + fraction : "");
}

/** Fee components in XLM. An all-zero day is unindexed: Soroban calls always pay. */
export function parseFeeDays(records: FeeRecord[]): FeeDay[] {
  return records
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? ""))
    .map((r) => {
      const exact = {
        compute: sumFeeAmounts([r.compute_fee]), ledger: sumFeeAmounts([r.ledger_read_write_fee]),
        rent: sumFeeAmounts([r.rent_fee]), other: sumFeeAmounts([r.inclusion_fee, r.events_return_fee, r.bandwidth_fee]),
        refunded: sumFeeAmounts([r.refunded]), net: sumFeeAmounts([r.net_charged]),
      };
      const known = Object.values(exact).some(value => value !== null && Number(value) > 0);
      return {
        date: r.date,
        compute: known ? num(exact.compute) : null,
        ledger: known ? num(exact.ledger) : null,
        rent: known ? num(exact.rent) : null,
        other: known ? num(exact.other) : null,
        refunded: known ? num(exact.refunded) : null,
        net: known ? num(exact.net) : null,
        complete: r.complete === true,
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
  const elapsed = Date.parse(through) + 86400000 - 1 - Date.parse(start);
  return Number.isFinite(elapsed) ? Math.max(0, Math.floor(elapsed / (7 * 86400000))) : 0;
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
  return records
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.cohort_start ?? ""))
    .map((r) => {
      const n = num(r.new_callers);
      const accounts = n === 0 && !coverageComplete ? null : n;
      const returns =
        r.returns ??
        (r.returned ?? []).map((value, week) => ({
          week,
          accounts: value,
          complete: r.complete?.[week] ?? false,
        }));
      const weeks = returns
        .filter((w) => w.week >= 1)
        .map((w) => {
          const value = num(w.accounts);
          return {
            week: w.week,
            returned:
              accounts === null || value === null || value > accounts
                ? null
                : value,
            complete: w.complete === true,
          };
        });
      return { start: r.cohort_start, accounts, weeks };
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

export type StatisticsCollection = Collection<StatisticsRecord> & {
  coverage?: Coverage;
  first_activity_date?: string;
};
export type FeeCollection = Collection<FeeRecord> & {
  coverage?: Coverage;
  attribution?: string;
};
export type CohortCollection = Collection<CohortRecord> & {
  coverage?: Coverage;
};
