export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "offline" | "paused";

/**
 * The connection status as it is worth showing. The live stream hands over
 * between connections every few seconds and reports "connecting" in between,
 * while ledgers keep arriving; the network hook itself reports "reconnecting"
 * once data is late and "offline" on failure. So after the stream has been
 * live, a hand-over still reads as live, and a label does not flap.
 */
export function steadyStatus(status: ConnectionStatus, wasLive: boolean): { shown: ConnectionStatus; live: boolean } {
  const live = status === "live" || (status === "connecting" && wasLive);
  return { shown: live ? "live" : status, live };
}

/** A longer delay than this is a stalled feed, not a delivery time. */
export const MAX_FEED_LAG = 15_000;

/** The countdown's clock: the local time, the last ledger seen and the feed's measured delay. */
export interface FeedClock {
  now: number;
  sequence: number | null;
  /** Milliseconds between a ledger's close and its arrival here. */
  lag: number;
  /** True once a ledger has arrived while watching, so `lag` is a measurement. */
  synced: boolean;
}

export const INITIAL_FEED_CLOCK: FeedClock = { now: 0, sequence: null, lag: 0, synced: false };

/**
 * Advances the countdown's clock. The feed delivers a ledger a few seconds
 * after it closed; counted from the chain's close time, every next ledger
 * would already be overdue on arrival. The delay is therefore measured on each
 * ledger that arrives while watching (the first came with the page and tells
 * nothing) and the caller sets its clock back by it.
 */
export function advanceFeedClock(previous: FeedClock, now: number, latest: { sequence: number; closedAt: number } | null): FeedClock {
  if (!latest) return { ...previous, now };
  const arrived = previous.sequence !== null && previous.sequence !== latest.sequence;
  return {
    now,
    sequence: latest.sequence,
    lag: arrived ? Math.min(MAX_FEED_LAG, Math.max(0, now - latest.closedAt)) : previous.lag,
    synced: previous.synced || arrived,
  };
}
