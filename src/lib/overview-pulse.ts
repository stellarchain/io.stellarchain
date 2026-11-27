import type { Ledger, Transaction } from "./stellar-model";

/** Stellar mainnet's target ledger close interval. */
export const TARGET_CLOSE_MS = 5000;

export interface PulseBar {
  sequence: number;
  successful: number;
  failed: number;
  operations: number;
  closedAt: number;
  /** Seconds since the previous contiguous ledger, when known. */
  close: number | null;
}

/** Oldest → newest bars for the most recent `count` ledgers. */
export function pulseBars(ledgers: Ledger[], count = 40): PulseBar[] {
  const sorted = [...new Map(ledgers.map((l) => [l.sequence, l])).values()].sort(
    (a, b) => a.sequence - b.sequence,
  );
  return sorted.slice(-count).map((l) => {
    const previous = sorted[sorted.indexOf(l) - 1];
    const closedAt = Date.parse(l.closed_at);
    return {
      sequence: l.sequence,
      successful: l.successful_transaction_count,
      failed: l.failed_transaction_count,
      operations: l.operation_count,
      closedAt,
      close:
        previous && previous.sequence === l.sequence - 1
          ? (closedAt - Date.parse(previous.closed_at)) / 1000
          : null,
    };
  });
}

/**
 * Progress toward the next close (0–1) and the expected close time, from the
 * latest close plus the observed mean interval (falls back to the target).
 * `overdue` once the expected time has passed.
 */
export function nextClose(bars: PulseBar[], now: number) {
  const last = bars.at(-1);
  if (!last || !Number.isFinite(last.closedAt)) return null;
  const closes = bars.map((b) => b.close).filter((c): c is number => c !== null && c > 0);
  const interval = closes.length
    ? (closes.reduce((a, b) => a + b, 0) / closes.length) * 1000
    : TARGET_CLOSE_MS;
  const expected = last.closedAt + interval;
  const elapsed = Math.max(0, now - last.closedAt);
  return {
    sequence: last.sequence + 1,
    interval,
    progress: Math.min(1, elapsed / interval),
    remaining: Math.max(0, expected - now),
    overdue: now > expected,
    /** Far past the expected close: the feed is likely stalled. */
    stale: now > last.closedAt + interval * 2,
  };
}

/** Standout records in the live window. */
export function pulseRecords(bars: PulseBar[], transactions: Transaction[]) {
  const busiest = bars.reduce<PulseBar | null>(
    (best, b) => (!best || b.operations > best.operations ? b : best),
    null,
  );
  const timed = bars.filter((b) => b.close !== null);
  const fastest = timed.reduce<PulseBar | null>(
    (best, b) => (!best || b.close! < best.close! ? b : best),
    null,
  );
  const priciest = transactions.reduce<Transaction | null>((best, tx) => {
    if (!/^\d+$/.test(tx.fee_charged)) return best;
    return !best || BigInt(tx.fee_charged) > BigInt(best.fee_charged) ? tx : best;
  }, null);
  const total = bars.reduce((n, b) => n + b.successful + b.failed, 0);
  const failed = bars.reduce((n, b) => n + b.failed, 0);
  return { busiest, fastest, priciest, total, failed };
}
