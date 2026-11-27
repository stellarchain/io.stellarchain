import type { ContractKind, DirectoryContract } from "./contract-directory";
import type { Collection } from "./explorer-discovery";

export type RankingPeriod = "24h" | "7d" | "30d" | "all";
export const RANKING_PERIODS: RankingPeriod[] = ["24h", "7d", "30d", "all"];

export interface Coverage {
  complete?: boolean;
  retained_from_ledger?: number;
  retained_through_ledger?: number;
  source?: string;
  reason?: string | null;
}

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

const count = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
};

/**
 * Period metrics for one ranking row, in the shape the directory table renders.
 * Values that fail basic reconciliation (failed or callers above calls) are
 * dropped rather than shown.
 */
export function rankingMetrics(row: ContractRanking) {
  const calls = count(row.invocations),
    failed = count(row.failed_invocations),
    callers = count(row.unique_callers);
  const consistent = (n: number | null) =>
    n !== null && calls !== null && n <= calls ? n : null;
  const success =
    calls && calls > 0 && consistent(failed) !== null
      ? ((calls - failed!) / calls) * 100
      : null;
  return {
    calls,
    failed: consistent(failed),
    callers: consistent(callers),
    success,
    partial: (row.complete ?? row.coverage?.complete) !== true,
  };
}
