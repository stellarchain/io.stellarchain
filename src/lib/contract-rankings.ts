import { reportsPartialArchiveCoverage } from "./archive-coverage";
import { parseSafeContractCount } from "./contract-count";
import type { ContractKind, DirectoryContract } from "./contract-directory";
import type { Collection } from "./explorer-discovery";

export type RankingPeriod = "24h" | "7d" | "30d" | "all";
export const RANKING_PERIODS: RankingPeriod[] = ["24h", "7d", "30d", "all"];

export type Coverage = {
  complete?: boolean;
  truncated?: boolean;
  missing_ranges?: readonly unknown[];
  retained_from_ledger?: number;
  retained_through_ledger?: number;
  source?: string;
  reason?: string | null;
};

/** One row of `GET /contracts/rankings`. */
export interface ContractRanking extends DirectoryContract {
  rank?: number;
  previous_rank?: number | null;
  invocations?: number;
  failed_invocations?: number;
  successful_invocations?: number;
  unique_callers?: number;
  success_rate?: number;
  share_pct?: number;
  complete?: boolean;
  coverage?: Coverage;
}
export interface ContractRankingCollection extends Collection<ContractRanking> {
  period?: RankingPeriod;
  period_start?: string;
  period_end?: string;
  total_count?: number;
  has_more?: boolean;
  coverage?: Coverage & { history_complete_from?: string };
}

export function rankingPeriod(value: string | null): RankingPeriod {
  return RANKING_PERIODS.includes(value as RankingPeriod)
    ? (value as RankingPeriod)
    : "24h";
}

export function contractRankingPath({
  period,
  kind,
  search,
  order,
}: {
  period: RankingPeriod;
  kind: ContractKind;
  search: string;
  order: "asc" | "desc";
}) {
  if (!RANKING_PERIODS.includes(period)) throw new Error("Unsupported period.");
  const params = new URLSearchParams({
    period,
    sort: "invocations",
    order: order === "asc" ? "asc" : "desc",
    limit: "30",
  });
  if (kind !== "all") params.set("executable_type", kind);
  if (search.trim()) params.set("search", search.trim().slice(0, 120));
  return "/contracts/rankings?" + params;
}

/** Period metrics only when the reported counts agree on the same invocation total. */
export function rankingMetrics(row: ContractRanking) {
  const calls = parseSafeContractCount(row.invocations);
  const reportedFailures = parseSafeContractCount(row.failed_invocations);
  const callers = parseSafeContractCount(row.unique_callers);
  const failed = calls !== null && reportedFailures !== null && reportedFailures <= calls &&
    (row.successful_invocations === undefined || parseSafeContractCount(row.successful_invocations) === calls - reportedFailures)
    ? reportedFailures : null;
  const partial = row.complete === false || reportsPartialArchiveCoverage(row.coverage) ||
    (row.complete !== true && row.coverage?.complete !== true);

  return {
    calls,
    failed,
    callers: callers !== null && calls !== null && callers <= calls ? callers : null,
    success: calls !== null && calls > 0 && failed !== null ? ((calls - failed) / calls) * 100 : null,
    partial,
  };
}
