import { dayOffset, validDay } from "./utc-day";
import { reportsCompleteArchiveCoverage, type ArchiveCoverageFlags } from "./archive-coverage";
import { parseContractCount, parseSafeContractCount } from "./contract-count";
import type { ContractEntry, Collection } from "./explorer-discovery";
import { StrKey } from "@stellar/stellar-sdk";
import { formatStellarAmount, STROOPS_PER_UNIT } from "./stellar-amount";
import { IS_MAINNET } from "./orion-origin.mjs";

export const SOROBAN_MAINNET_START = "2024-02-20";
export type ContractKind = "all" | "wasm" | "stellar_asset";
export type ContractSort = "invocations_24h" | "created_ledger";
export type ContractMetric =
  | "invocations"
  | "active"
  | "success"
  | "instructions";
export interface DirectoryContract extends Partial<ContractEntry> {
  contract_id: string;
  paging_token?: string;
  archived?: boolean;
  created_ledger?: number | null;
  live_until_ledger?: number;
  wasm_size_bytes?: number;
  function_mix_24h?: {
    function_name?: string;
    fn?: string;
    calls_24h?: number;
    failed_calls_24h?: number;
  }[];
  token?: {
    name?: string;
    symbol?: string;
    asset_code?: string;
    asset_issuer?: string;
    asset_type?: string;
  } | null;
}
export interface ContractCollection extends Collection<DirectoryContract> {
  activity_coverage?: ArchiveCoverageFlags & { source?: string; window?: string };
  _embedded: Collection<DirectoryContract>["_embedded"] & {
    total_indexed?: number;
    latest_ledger?: number;
    invocations_24h?: number;
    unique_callers_24h?: number;
    failed_invocations_24h?: number;
    top_functions_24h?: {
      function_name: string;
      calls_24h: number;
      share_pct?: number;
    }[];
  };
}
export function contractDirectoryPath({
  search,
  kind,
  sort,
  order,
}: {
  search: string;
  kind: ContractKind;
  sort: ContractSort;
  order: "asc" | "desc";
}) {
  if (
    !["all", "wasm", "stellar_asset"].includes(kind) ||
    !["invocations_24h", "created_ledger"].includes(sort) ||
    !["asc", "desc"].includes(order)
  )
    throw new Error("Unsupported contract filter.");
  if (search.length > 120) throw new Error("Search by a contract identifier.");
  const params = new URLSearchParams({
    limit: "30",
    order,
    sort,
    fields:
      "contract_id,id,paging_token,executable_type,source_account,invocations_24h,unique_callers_24h,failed_invocations_24h,last_modified_ledger,created_ledger,activity,activity_coverage,function_mix_24h,wasm_hash,wasm_size_bytes,archived,live_until_ledger,token",
  });
  if (kind !== "all") params.set("executable_type", kind);
  if (search.trim()) params.set("search", search.trim());
  return "/contracts?" + params;
}
export function contractRowMetrics(row: Partial<DirectoryContract>) {
  const calls = parseSafeContractCount(row.invocations_24h),
    failed = parseSafeContractCount(row.failed_invocations_24h),
    callers = parseSafeContractCount(row.unique_callers_24h);
  const complete = reportsCompleteArchiveCoverage(row.activity_coverage);
  return {
    calls,
    failed:
      failed !== null && calls !== null && failed <= calls ? failed : null,
    callers:
      callers !== null && calls !== null && callers <= calls ? callers : null,
    success:
      complete &&
      calls !== null &&
      calls > 0 &&
      failed !== null &&
      failed <= calls
        ? ((calls - failed) / calls) * 100
        : null,
    partial: !complete,
  };
}
export function contractId(row: Partial<DirectoryContract>): string | null {
  const id = row.contract_id ?? row.id;
  return id && StrKey.isValidContract(id) ? id : null;
}
export interface ContractHistoryRange {
  from: string;
  to: string;
  days: number;
  previousFrom: string | null;
  previousTo: string | null;
}
export function contractHistoryRange(
  now: number,
  period: string,
): ContractHistoryRange | null {
  if (!Number.isFinite(now) || now <= 0 || (!IS_MAINNET && period === "all")) return null;
  const anchor = new Date(now).toISOString().slice(0, 10),
    to = dayOffset(anchor, -1);
  const count =
    ({ "7": 7, "30": 30, "90": 90, "365": 365 } as Record<string, number>)[
      period
    ] ?? 30;
  const from =
    period === "all" ? SOROBAN_MAINNET_START : dayOffset(to, 1 - count);
  return {
    from,
    to,
    days: (Date.parse(to) - Date.parse(from)) / 86400000 + 1,
    previousFrom: period === "all" ? null : dayOffset(from, -count),
    previousTo: period === "all" ? null : dayOffset(from, -1),
  };
}
export interface ContractDay {
  timestamp: string;
  complete?: boolean;
  invocations?: unknown;
  failed_calls?: unknown;
  active?: unknown;
  resource_fees?: unknown;
  instructions?: unknown;
}
export interface ContractChartDay {
  date: string;
  invocations: number | null;
  active: number | null;
  success: number | null;
  instructions: number | null;
  fees: number | null;
  raw: ContractDay | null;
}
export interface ContractMetricSummary {
  value: number | null;
  exact: string | null;
  change: number | null;
}
export const CONTRACT_METRICS: {
  id: ContractMetric;
  title: string;
  unit: string;
  definition: string;
}[] = [
  {
    id: "invocations",
    title: "Calls",
    unit: "calls",
    definition:
      "Reported contract invocations across completed UTC days. Transactions and nested function calls are separate measures.",
  },
  {
    id: "active",
    title: "Active contracts / day",
    unit: "contracts",
    definition:
      "Mean daily active contracts. This is not a count of distinct contracts across the entire selected period.",
  },
  {
    id: "success",
    title: "Execution success",
    unit: "%",
    definition:
      "Successful reported invocations divided by total invocations, weighted across the selected period. This is execution outcome, not contract safety.",
  },
  {
    id: "instructions",
    title: "CPU instructions",
    unit: "instructions",
    definition:
      "Reported CPU instructions across the period. Stellar uses multidimensional resources; these are not Ethereum gas or Solana compute units.",
  },
];
export function contractNetworkModel(
  rows: ContractDay[],
  range: ContractHistoryRange,
) {
  const byDay = new Map<string, ContractDay | null>();
  for (const row of rows) {
    if (typeof row?.timestamp !== "string") continue;
    const day = row.timestamp.slice(0, 10);
    if (validDay(day)) byDay.set(day, byDay.has(day) ? null : row);
  }
  const window = (from: string, to: string): ContractChartDay[] => {
    const result: ContractChartDay[] = [];
    for (let day = from; day <= to; day = dayOffset(day, 1)) {
      const source = byDay.get(day),
        row = source?.complete === true ? source : null;
      const calls = parseContractCount(row?.invocations),
        failed = parseContractCount(row?.failed_calls),
        active = parseContractCount(row?.active),
        fees = parseContractCount(row?.resource_fees),
        instructions = parseContractCount(row?.instructions);
      result.push({
        date: day,
        raw: row,
        invocations: calls === null ? null : Number(calls),
        active: active === null ? null : Number(active),
        fees: fees === null ? null : Number(fees) / Number(STROOPS_PER_UNIT),
        instructions: instructions === null ? null : Number(instructions),
        success:
          calls !== null &&
          calls > BigInt(0) &&
          failed !== null &&
          failed <= calls
            ? Number(((calls - failed) * BigInt(1000000)) / calls) / 10000
            : null,
      });
    }
    return result;
  };
  const summarize = (
    days: ContractChartDay[],
    key: ContractMetric | "fees",
  ): ContractMetricSummary => {
    if (
      !days.length ||
      (key === "success"
        ? days.some((day) => {
            const calls = parseContractCount(day.raw?.invocations);
            const failed = parseContractCount(day.raw?.failed_calls);
            return calls === null || failed === null || failed > calls;
          })
        : days.some((day) => day[key] === null))
    )
      return { value: null, exact: null, change: null };
    if (key === "active") {
      const total = days.reduce(
        (sum, day) => sum + parseContractCount(day.raw!.active)!,
        BigInt(0),
      );
      return {
        value: Number(total) / days.length,
        exact: (Number(total) / days.length).toLocaleString("en-US", {
          maximumFractionDigits: 2,
        }),
        change: null,
      };
    }
    if (key === "success") {
      const calls = days.reduce(
          (sum, day) => sum + parseContractCount(day.raw!.invocations)!,
          BigInt(0),
        ),
        failures = days.reduce(
          (sum, day) => sum + parseContractCount(day.raw!.failed_calls)!,
          BigInt(0),
        );
      const value =
        calls > BigInt(0)
          ? Number(((calls - failures) * BigInt(1000000)) / calls) / 10000
          : null;
      return {
        value,
        exact: value === null ? null : value.toFixed(4) + "%",
        change: null,
      };
    }
    const field = key === "fees" ? "resource_fees" : key;
    const total = days.reduce(
      (sum, day) => sum + parseContractCount(day.raw![field])!,
      BigInt(0),
    );
    return {
      value: key === "fees" ? Number(total) / Number(STROOPS_PER_UNIT) : Number(total),
      exact: key === "fees" ? formatStellarAmount(total) : total.toString(),
      change: null,
    };
  };
  const days = window(range.from, range.to),
    previous =
      range.previousFrom && range.previousTo
        ? window(range.previousFrom, range.previousTo)
        : [];
  const summary = Object.fromEntries(
    (["invocations", "active", "success", "instructions", "fees"] as const).map(
      (key) => {
        const current = summarize(days, key),
          before = summarize(previous, key);
        return [
          key,
          {
            ...current,
            change:
              current.value !== null &&
              before.value !== null &&
              (key === "success" || before.value > 0)
                ? key === "success"
                  ? current.value - before.value
                  : ((current.value - before.value) / before.value) * 100
                : null,
          },
        ];
      },
    ),
  ) as Record<ContractMetric | "fees", ContractMetricSummary>;
  return {
    days,
    summary,
    covered: days.filter((day) => day.raw !== null).length,
    expected: range.days,
  };
}
