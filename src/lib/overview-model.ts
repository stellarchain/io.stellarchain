import type { Ledger, Statistic } from "./stellar-model";

export interface OverviewLedgerPoint {
  key: string;
  sequence: number;
  successful: number;
  failed: number;
  total: number;
  operations: number;
  tps: number | null;
  closeTime: number | null;
  successRate: number | null;
}
export interface OverviewPaymentPoint {
  key: string;
  successful: number | null;
  failed: number | null;
  total: number | null;
  state: "complete" | "partial" | "missing";
}
export interface OverviewDailyMetric {
  key: string;
  value: number;
  change: number | null;
  points: { key: string; value: number | null }[];
}

export function overviewLedgerWindow(ledgers: Ledger[]) {
  const sorted = [
    ...new Map(ledgers.map((row) => [row.sequence, row])).values(),
  ].sort((a, b) => a.sequence - b.sequence);
  const points: OverviewLedgerPoint[] = sorted.map((row, index) => {
    const previous = sorted[index - 1];
    const seconds = previous
      ? (Date.parse(row.closed_at) - Date.parse(previous.closed_at)) / 1000
      : 0;
    const measured =
      previous && previous.sequence + 1 === row.sequence && seconds > 0;
    const total =
      row.successful_transaction_count + row.failed_transaction_count;
    return {
      key: row.closed_at,
      sequence: row.sequence,
      successful: row.successful_transaction_count,
      failed: row.failed_transaction_count,
      total,
      operations: row.operation_count,
      tps: measured ? total / seconds : null,
      closeTime: measured ? seconds : null,
      successRate: total
        ? (row.successful_transaction_count / total) * 100
        : null,
    };
  });
  const total = points.reduce((sum, p) => sum + p.total, 0);
  const successful = points.reduce((sum, p) => sum + p.successful, 0);
  const seconds = points
    .slice(1)
    .reduce((sum, p) => sum + (p.closeTime ?? 0), 0);
  const continuous =
    points.length > 1 && points.slice(1).every((p) => p.closeTime !== null);
  const half = Math.floor(points.length / 2);
  const before = points.slice(0, half).reduce((sum, p) => sum + p.total, 0);
  const after = points.slice(-half).reduce((sum, p) => sum + p.total, 0);
  return {
    points,
    total,
    operations: points.reduce((sum, p) => sum + p.operations, 0),
    tps: continuous
      ? points.slice(1).reduce((sum, p) => sum + p.total, 0) / seconds
      : null,
    closeTime: continuous ? seconds / (points.length - 1) : null,
    successRate: total ? (successful / total) * 100 : null,
    change: half
      ? {
          before,
          after,
          percent: before ? (after / before - 1) * 100 : null,
          ledgers: half,
        }
      : null,
  };
}

const DAY = 86400000;
function dayTime(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const time = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === day
    ? time
    : null;
}
function count(value: unknown): number | null {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+$/.test(value))
  )
    return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
export function overviewPayments(
  rows: Statistic[],
  today: string,
  days: number,
) {
  const end = dayTime(today);
  const byDay = new Map(rows.map((row) => [row.timestamp.slice(0, 10), row]));
  const points: OverviewPaymentPoint[] =
    end === null || !Number.isInteger(days) || days < 1 || days > 366
      ? []
      : Array.from({ length: days }, (_, index) => {
          const key = new Date(end - (days - index - 1) * DAY)
            .toISOString()
            .slice(0, 10);
          const row = byDay.get(key);
          const direct = count(row?.direct),
            path = count(row?.path);
          const present =
            direct !== null &&
            path !== null &&
            Number.isSafeInteger(direct + path);
          return {
            key,
            successful: present ? direct : null,
            failed: present ? path : null,
            total: present ? direct + path : null,
            state: !present
              ? "missing"
              : key < today && row?.complete === true
                ? "complete"
                : "partial",
          };
        });
  const coveredDays = points.filter((p) => p.total !== null).length;
  const sum = points.reduce((n, p) => n + (p.total ?? 0), 0);
  return {
    points,
    total:
      points.length &&
      coveredDays === points.length &&
      Number.isSafeInteger(sum)
        ? sum
        : null,
    coveredDays,
    hasPartial: points.some((p) => p.state === "partial"),
  };
}
export function overviewDailyMetric(
  rows: Statistic[],
  field: string,
  today: string,
): OverviewDailyMetric | null {
  if (dayTime(today) === null) return null;
  const complete = rows
    .filter(
      (row) =>
        row.complete === true &&
        row.timestamp.slice(0, 10) < today &&
        dayTime(row.timestamp.slice(0, 10)) !== null,
    )
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const latest = complete.at(-1);
  const value = count(latest?.[field]);
  if (!latest || value === null) return null;
  const key = latest.timestamp.slice(0, 10);
  const previousKey = new Date(dayTime(key)! - DAY).toISOString().slice(0, 10);
  const previous = count(
    complete.find((row) => row.timestamp.startsWith(previousKey))?.[field],
  );
  const byDay = new Map(
    complete.map((row) => [row.timestamp.slice(0, 10), row]),
  );
  const points = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(dayTime(key)! - (13 - index) * DAY)
      .toISOString()
      .slice(0, 10);
    return { key: day, value: count(byDay.get(day)?.[field]) };
  });
  return {
    key,
    value,
    change:
      previous !== null && previous > 0 ? (value / previous - 1) * 100 : null,
    points,
  };
}
