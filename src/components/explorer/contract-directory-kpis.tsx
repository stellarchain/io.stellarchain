"use client";

import { contractDirectorySummary } from "@/lib/contract-directory-summary";
import { contractId, contractRowMetrics, type ContractCollection } from "@/lib/contract-directory";
import { safeNumber, useContractNames } from "@/widgets/stellar/_contracts-parts";
import { ContractCallersWidget } from "@/widgets/stellar/contract-callers";
import { ContractCoverageWidget } from "@/widgets/stellar/contract-coverage";
import { ContractInvocationsWidget } from "@/widgets/stellar/contract-invocations";
import { ContractLeadersWidget, type ContractLeader } from "@/widgets/stellar/contract-leaders";
import { ContractSuccessWidget } from "@/widgets/stellar/contract-success";
import { ContractTopFunctionsWidget } from "@/widgets/stellar/contract-top-functions";
import { ContractTotalWidget } from "@/widgets/stellar/contract-total";

/**
 * The contract network as a board: the busiest contracts, the day's totals and
 * what stands behind them. `ranked` replaces the day's leaders with a longer
 * period's when the list below is showing one.
 */
export function ContractDirectoryKpis({
  data,
  loading,
  error,
  retry,
  ranked,
}: {
  data?: ContractCollection;
  loading: boolean;
  error?: string;
  retry: () => void;
  ranked?: { leaders: ContractLeader[]; period: string; partial: boolean; loading: boolean; unavailable: boolean };
}) {
  const summary = contractDirectorySummary(data);
  const name = useContractNames();
  const records = (data?._embedded.records ?? []).filter((row) => contractId(row));
  const total = safeNumber(summary.total),
    calls = safeNumber(summary.calls),
    callers = safeNumber(summary.callers);
  const rows = records.map((row) => ({ row, metrics: contractRowMetrics(row) }));
  const dayLeaders: ContractLeader[] = rows.map(({ row, metrics }) => ({
    id: row.contract_id,
    fn: row.function_mix_24h?.[0]?.function_name ?? row.function_mix_24h?.[0]?.fn ?? null,
    asset: row.executable_type === "stellar_asset",
    calls: metrics.calls,
    share: calls && metrics.calls !== null && metrics.calls <= calls ? (metrics.calls / calls) * 100 : null,
    success: metrics.success,
  }));
  const mix = records.length ? { wasm: records.filter((row) => row.executable_type === "wasm").length, asset: records.filter((row) => row.executable_type === "stellar_asset").length } : null;
  const functions = (data?._embedded.top_functions_24h ?? [])
    .filter((item) => item.function_name && Number.isFinite(item.calls_24h))
    .map((item) => ({
      name: item.function_name,
      calls: item.calls_24h,
      share: typeof item.share_pct === "number" ? item.share_pct : calls ? (item.calls_24h / calls) * 100 : null,
    }));
  const failed = safeNumber(data?._embedded.failed_invocations_24h);
  // When the network's outcome coverage is partial there is no network rate, but
  // the listed contracts have theirs: show those, weighted by calls, and say so.
  const measured = rows.filter(({ metrics }) => metrics.success !== null && metrics.calls !== null && metrics.calls > 0);
  const measuredCalls = measured.reduce((sum, { metrics }) => sum + metrics.calls!, 0);
  const listedRate = summary.success === null && measuredCalls ? measured.reduce((sum, { metrics }) => sum + metrics.calls! * metrics.success!, 0) / measuredCalls : null;
  // Loading only before the first summary; a refresh keeps the figures on screen.
  const pending = loading && !data;
  return (
    <section aria-label="Contract network KPIs" aria-busy={loading} className="shelf-grid">
      <div className="bento">
        <ContractLeadersWidget
          index={0}
          leaders={ranked?.leaders ?? dayLeaders}
          loading={ranked ? ranked.loading : pending}
          unavailable={ranked ? ranked.unavailable : !!error && !data}
          period={ranked?.period ?? "Rolling 24h"}
          partial={ranked ? ranked.partial : !!data && summary.partial}
        />
        <ContractTotalWidget index={1} total={total} loading={pending} mix={mix} />
        <ContractInvocationsWidget
          index={2}
          calls={calls}
          loading={pending}
          leaders={rows.filter(({ metrics }) => metrics.calls !== null).map(({ row, metrics }) => ({ name: name(row.contract_id).name, calls: metrics.calls! }))}
        />
        <ContractCallersWidget
          index={3}
          callers={callers}
          loading={pending}
          leaders={rows
            .filter(({ metrics }) => metrics.callers !== null)
            .map(({ row, metrics }) => ({ name: name(row.contract_id).name, callers: metrics.callers! }))
            .sort((a, b) => b.callers - a.callers)}
        />
        <ContractSuccessWidget
          index={4}
          rate={summary.success ?? listedRate}
          loading={pending}
          subtitle={listedRate !== null ? `Top ${measured.length} listed · 24h` : "Rolling 24h"}
          note={
            summary.success !== null && failed !== null
              ? `${failed.toLocaleString("en-US")} failed calls`
              : listedRate !== null
                ? "Weighted by calls"
              : data
                ? summary.partial
                  ? "Outcomes incomplete"
                  : "Outcomes unavailable"
                : error
                  ? "Summary unavailable"
                  : "Successful observed invocations"
          }
        />
        <ContractTopFunctionsWidget index={5} functions={functions} loading={pending} />
        <ContractCoverageWidget index={6} partial={summary.partial} loaded={!!data} stale={!!data && !!error} error={error} retry={retry} latestLedger={data?._embedded.latest_ledger} />
      </div>
    </section>
  );
}
