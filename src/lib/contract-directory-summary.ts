interface ContractSummarySource {
  _embedded?: {
    total_indexed?: unknown;
    invocations_24h?: unknown;
    unique_callers_24h?: unknown;
    failed_invocations_24h?: unknown;
  };
  activity_coverage?: { complete?: boolean; window?: string };
}

function count(value: unknown): bigint | null {
  if (typeof value === "number")
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  return typeof value === "string" && /^\d+$/.test(value)
    ? BigInt(value)
    : null;
}

export function contractDirectorySummary(
  source: ContractSummarySource | undefined,
) {
  const data = source?._embedded;
  const coverage = source?.activity_coverage;
  const rolling = coverage?.window === "rolling_24h";
  const calls = rolling ? count(data?.invocations_24h) : null;
  const callers = rolling ? count(data?.unique_callers_24h) : null;
  const failed = rolling ? count(data?.failed_invocations_24h) : null;
  const partial = !rolling || coverage?.complete !== true;
  return {
    total: count(data?.total_indexed),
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
