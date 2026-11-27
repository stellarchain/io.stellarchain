// One claimable balance, read for its page: who can claim, when, and in words.
import { canClaimAt, claimWindow, neverClaimable, type ClaimPredicate } from "./claimable-insights";
import type { Claimable } from "./explorer-discovery";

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

const utc = (time: number) =>
  Number.isFinite(new Date(time).getTime())
    ? new Date(time).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
    : "the far future";

const before = (node: ClaimPredicate, created: number): number | null => {
  if (node.abs_before_epoch && /^\d+$/.test(node.abs_before_epoch)) return Number(node.abs_before_epoch) * 1000;
  if (node.abs_before) return Date.parse(node.abs_before);
  if (node.rel_before !== undefined && Number.isFinite(created)) return created + Number(node.rel_before) * 1000;
  return null;
};

/**
 * A claim predicate as a sentence fragment that follows "Can claim ". The
 * exact predicate stays on the page beside it: these words are a reading aid.
 */
export function predicateWords(predicate: unknown, created: number, depth = 0): string {
  const node = predicate as ClaimPredicate | null;
  if (!node || typeof node !== "object" || depth > 4) return "under a condition this page cannot read";
  if (node.unconditional) return "at any time";
  const limit = before(node, created);
  if (limit !== null) return `before ${utc(limit)}`;
  if (node.not) {
    if (node.not.unconditional) return "never";
    const inner = before(node.not, created);
    if (inner !== null) return `from ${utc(inner)}`;
    return `unless it could claim ${predicateWords(node.not, created, depth + 1)}`;
  }
  const join = node.and ? "and" : node.or ? "or" : null;
  const parts = node.and ?? node.or;
  if (join && Array.isArray(parts)) return parts.map((part) => predicateWords(part, created, depth + 1)).join(` ${join} `);
  return "under a condition this page cannot read";
}

/** Every claimant of a balance with its role, its state now and its condition in words. */
export function claimantReadings(balance: Claimable, now: number): ClaimantReading[] {
  const created = Date.parse(balance.last_modified_time);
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

export interface ClaimTrack {
  from: number;
  to: number;
  /** Where "now" sits on the track, 0 to 1. */
  now: number;
  /** Open stretches of each claimant, as fractions of the track, in claimant order. */
  open: [number, number][][];
}

/**
 * One time scale for all claimants: from the balance's last change to a little
 * past the last moment anything changes, sampled so any predicate draws.
 */
export function claimTrack(balance: Claimable, readings: ClaimantReading[], now: number, samples = 96): ClaimTrack {
  const created = Date.parse(balance.last_modified_time);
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
