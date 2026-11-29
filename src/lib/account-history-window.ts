import { dayOffset, validDay } from "./utc-day";
import { STELLAR_HISTORY_START } from "./chain-history";
import { reportsCompleteArchiveCoverage, type ArchiveCoverageFlags } from "./archive-coverage";
import { parseActivityAggregate } from "./account-activity";
import { parseAccountValueHistory } from "./account-value-history";
import { accountCustomRange, type AccountHistoryWindow } from "./account-history-range";
import { controlledHistoryRead, type HistoryReadControl } from "./history-control";
import { recordedChainTime } from "./recorded-chain-time";

type Reader = (path: string) => Promise<unknown>;
export function accountHistoryStart(raw: unknown, to: string): string {
  const response = raw as {
    coverage?: ArchiveCoverageFlags;
    _embedded?: { records?: { created_at?: string }[] };
  };
  if (!Array.isArray(response?._embedded?.records))
    throw new Error(
      "The account's earliest activity is unavailable. Please try again.",
    );
  const first = response._embedded.records[0]?.created_at;
  if (first === undefined) return STELLAR_HISTORY_START;
  const time = recordedChainTime.safeParse(first);
  const day = time.success ? dayOffset(time.data, 0) : null;
  if (!validDay(day) || day >= to)
    throw new Error("The account's earliest activity could not be verified.");
  return reportsCompleteArchiveCoverage(response.coverage) && day >= STELLAR_HISTORY_START
    ? day
    : STELLAR_HISTORY_START;
}
function historyEnd(observedAt: number) {
  if (!Number.isFinite(observedAt) || observedAt <= 0)
    throw new Error("A valid history observation time is required.");
  return dayOffset(new Date(observedAt).toISOString().slice(0, 10), 1);
}
export function fullHistoryKey(
  id: string,
  observedAt: number,
  kind: "activity" | "value-history",
  window?: AccountHistoryWindow,
) {
  return /^G[A-Z2-7]{55}$/.test(id) &&
    Number.isFinite(observedAt) &&
    observedAt > 0
    ? `account-history:${id}:${kind}:${window ? window.from + ":" + window.to : "all:" + historyEnd(observedAt)}`
    : null;
}
async function readWindows<T>(
  id: string,
  observedAt: number,
  kind: "activity" | "value-history",
  read: Reader,
  parse: (
    raw: unknown,
    expected: { accountId: string; from: string; to: string },
  ) => T,
  selected?: AccountHistoryWindow,
  control: HistoryReadControl = {},
) {
  const readPage = controlledHistoryRead(control, read);
  const to = selected?.to ?? historyEnd(observedAt);
  const from = selected
    ? accountCustomRange(selected.from, dayOffset(selected.to, -1), observedAt).from
    : accountHistoryStart(
        await readPage(`/accounts/${id}/operations?limit=1&order=asc&include_failed=true`),
        to,
      );
  const windows: { from: string; to: string }[] = [];
  for (let start = from; start < to;) {
    const end = dayOffset(start, 365) < to ? dayOffset(start, 365) : to;
    windows.push({ from: start, to: end });
    start = end;
  }
  const result: T[] = new Array(windows.length);
  let next = 0,
    failed = false;
  await Promise.all(
    Array.from({ length: Math.min(2, windows.length) }, async () => {
      while (!failed) {
        const index = next++,
          window = windows[index];
        if (!window) break;
        try {
          const params = new URLSearchParams({
            ...window,
            granularity: "day",
            ...(kind === "activity"
              ? { include_failed: "true" }
              : { quote: "USDC" }),
          });
          result[index] = parse(
            await readPage(`/accounts/${id}/${kind}?${params}`),
            { accountId: id, ...window },
          );
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
  return { from, to, pages: result };
}
function coverage(
  pages: {
    coverage: {
      status: string;
      gaps: { from: string; to: string; reason: string }[];
    };
  }[],
) {
  return {
    status: pages.every((p) => p.coverage.status === "complete")
      ? ("complete" as const)
      : pages.every((p) => p.coverage.status === "unavailable")
        ? ("unavailable" as const)
        : ("partial" as const),
    gaps: pages.flatMap((p) => p.coverage.gaps),
  };
}
export async function loadFullValueHistory(
  id: string,
  observedAt: number,
  read: Reader,
  selected?: AccountHistoryWindow,
  control: HistoryReadControl = {},
) {
  const { from, to, pages } = await readWindows(
    id,
    observedAt,
    "value-history",
    read,
    parseAccountValueHistory,
    selected,
    control,
  );
  const last = pages.at(-1)!;
  return {
    ...last,
    range: { ...last.range, from, to },
    coverage: coverage(pages),
    buckets: pages.flatMap((p) => p.buckets),
    points: pages.flatMap((p) => p.points),
  };
}
export async function loadFullActivityHistory(
  id: string,
  observedAt: number,
  read: Reader,
  selected?: AccountHistoryWindow,
  control: HistoryReadControl = {},
) {
  const { from, to, pages } = await readWindows(
    id,
    observedAt,
    "activity",
    read,
    parseActivityAggregate,
    selected,
    control,
  );
  const last = pages.at(-1)!,
    combined = coverage(pages);
  const sum = (key: keyof typeof last.summary) => {
    if (combined.status !== "complete") return null;
    const value = pages.reduce((total, p) => total + p.summary[key]!, 0);
    if (!Number.isSafeInteger(value))
      throw new Error("The full-history count is too large to display safely.");
    return value;
  };
  const operations = sum("operation_count"),
    success = sum("successful_operation_count");
  return {
    ...last,
    range: { ...last.range, from, to },
    coverage: combined,
    summary: {
      operation_count: operations,
      successful_operation_count: success,
      failed_operation_count: sum("failed_operation_count"),
      transaction_count: sum("transaction_count"),
      active_day_count: sum("active_day_count"),
    },
    model: {
      days: pages.flatMap((p) => p.model.days),
      operations,
      activeDays: sum("active_day_count"),
      successRate:
        operations && success !== null ? (success / operations) * 100 : null,
    },
  };
}
