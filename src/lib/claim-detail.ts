// One claimable balance, read for its page: who can claim, when, and in words.
import { canClaimAt, claimWindow, neverClaimable, predicateWords } from "./claimable-insights";
import type { ClaimableDetailRecord } from "./claimable-detail-read";

type ClaimEvidence = Pick<ClaimableDetailRecord, "claimants" | "sponsor" | "last_modified_time"> & { created_at?: string | null };

// Older responses omitted creation evidence. Explicitly unknown modern origins
// cannot be inferred from the last time the balance changed.
const claimStart = (balance: ClaimEvidence) => Date.parse((balance.created_at === undefined ? balance.last_modified_time : balance.created_at) ?? "");

export type ClaimantRole = "recipient" | "sponsor" | "marker";
/** A claimant's state now: it can claim, it will be able to, its window has passed, or it never could. */
export type ClaimantState = "open" | "later" | "closed" | "never" | "unverified";

export interface ClaimantReading {
  destination: string;
  role: ClaimantRole;
  state: ClaimantState;
  /** The next time the claim opens or closes, when the predicate sets one. */
  opensAt: number | null;
  closesAt: number | null;
  /** The predicate in plain words. */
  words: string;
  predicate: unknown;
}

/** Every claimant of a balance with its role, its state now and its condition in words. */
export function claimantReadings(balance: ClaimEvidence, now: number): ClaimantReading[] {
  const created = claimStart(balance);
  const others = balance.claimants.some((claimant) => claimant.destination !== balance.sponsor);
  return balance.claimants.map((claimant) => {
    const words = predicateWords(claimant.predicate, created);
    try {
      const never = neverClaimable(claimant.predicate, created);
      const window = claimWindow(claimant.predicate, now, created);
      // The sponsor is a recipient too when it is the only claimant.
      const role: ClaimantRole = never ? "marker" : claimant.destination === balance.sponsor && others ? "sponsor" : "recipient";
      const state: ClaimantState = never ? "never" : window.open ? "open" : window.opensAt !== null ? "later" : "closed";
      return { destination: claimant.destination, role, state, opensAt: window.opensAt, closesAt: window.closesAt, words, predicate: claimant.predicate };
    } catch {
      return { destination: claimant.destination, role: "recipient", state: "unverified", opensAt: null, closesAt: null, words, predicate: claimant.predicate };
    }
  });
}

/**
 * The claimants in one line, as of the same observation as the readings.
 * Only an open window counts as able to claim: a claimant whose window has
 * closed, has not opened yet or could not be read is named as that instead.
 */
export function claimantSummary(readings: readonly Pick<ClaimantReading, "state">[]): string {
  const count = (state: ClaimantState) => readings.filter((reading) => reading.state === state).length;
  const rest = (["later", "closed", "never", "unverified"] as const).map((state) => [count(state), state] as const).filter(([total]) => total > 0);
  return [`${count("open")} can claim now`, ...rest.map(([total, state]) => `${total} ${state}`)].join(" · ");
}

export interface ClaimTrack {
  from: number;
  to: number;
  /** Where "now" sits on the track, 0 to 1. */
  now: number;
  /** Open stretches of each claimant, as fractions of the track, in claimant order. */
  open: [number, number][][];
}

/**
 * One time scale for all claimants: from the balance's origin to a little
 * past the last moment anything changes, sampled so any predicate draws.
 */
export function claimTrack(balance: ClaimEvidence, readings: ClaimantReading[], now: number, samples = 96): ClaimTrack {
  const created = claimStart(balance);
  const from = Number.isFinite(created) ? Math.min(created, now) : now;
  const edges = readings.flatMap((reading) => [reading.opensAt, reading.closesAt]).filter((time): time is number => time !== null && Number.isFinite(time));
  const last = Math.max(now, ...edges);
  const span = Math.max(last - from, 3600000);
  const to = last + span * 0.2;
  const at = (i: number) => from + ((to - from) * i) / samples;
  const open = readings.map((reading) => {
    const runs: [number, number][] = [];
    let start: number | null = null;
    for (let i = 0; i <= samples; i++) {
      const can = i < samples && reading.state !== "unverified" && canClaimAt(reading.predicate, at(i) + 1, created);
      if (can && start === null) start = i;
      if (!can && start !== null) {
        runs.push([start / samples, i / samples]);
        start = null;
      }
    }
    return runs;
  });
  return { from, to, now: (now - from) / (to - from), open };
}
