import { parseContractCount } from "./contract-count";
import { reportsCompleteArchiveCoverage, type ArchiveCoverageFlags } from "./archive-coverage";

interface ContractSummarySource {
  _embedded?: {
    total_indexed?: unknown;
    invocations_24h?: unknown;
    unique_callers_24h?: unknown;
    failed_invocations_24h?: unknown;
  };
  activity_coverage?: ArchiveCoverageFlags & { window?: string };
}

export function contractDirectorySummary(
  source: ContractSummarySource | undefined,
) {
  const data = source?._embedded;
  const coverage = source?.activity_coverage;
  const rolling = coverage?.window === "rolling_24h";
  const calls = rolling ? parseContractCount(data?.invocations_24h) : null;
  const callers = rolling ? parseContractCount(data?.unique_callers_24h) : null;
  const failed = rolling ? parseContractCount(data?.failed_invocations_24h) : null;
  const partial = !rolling || !reportsCompleteArchiveCoverage(coverage);
  return {
    total: parseContractCount(data?.total_indexed),
    calls,
    callers:
      callers !== null && calls !== null && callers <= calls ? callers : null,
    success:
      !partial &&
      calls !== null &&
      calls > BigInt(0) &&
      failed !== null &&
      failed <= calls
        ? Number(((calls - failed) * BigInt(1000000)) / calls) / 10000
        : null,
    partial,
  };
}
