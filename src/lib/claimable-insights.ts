import { StrKey } from "@stellar/stellar-sdk/base";
import type { ClaimableDetailRecord } from "./claimable-detail-read";
import { assetKey, type Claimable } from "./explorer-discovery";
import { parseIssuedAssetId } from "./stellar-model";

/** Horizon claim predicate (one node of the predicate tree). */
export interface ClaimPredicate {
  unconditional?: boolean;
  abs_before?: string;
  abs_before_epoch?: string;
  rel_before?: string | number;
  not?: ClaimPredicate;
  and?: ClaimPredicate[];
  or?: ClaimPredicate[];
}

const MAX_TIME = BigInt("9223372036854775807");
const MILLIS = BigInt(1000);
const deadline = (p: ClaimPredicate, created: number): bigint | null => {
  if (p.abs_before_epoch && /^\d+$/.test(p.abs_before_epoch))
    return BigInt(p.abs_before_epoch) * MILLIS;
  if (p.abs_before) {
    const t = Date.parse(p.abs_before);
    return Number.isFinite(t) ? BigInt(t) : null;
  }
  if (p.rel_before !== undefined && Number.isFinite(created)) {
    const end = BigInt(Math.trunc(created)) + BigInt(p.rel_before) * MILLIS;
    return end > MAX_TIME * MILLIS ? MAX_TIME * MILLIS : end;
  }
  return null;
};

/** Validate before applying boolean logic: an unknown condition is not false. */
function validPredicate(value: unknown, created: number, depth = 1): value is ClaimPredicate {
  if (!value || typeof value !== "object" || Array.isArray(value) || depth > 4) return false;
  const node = value as ClaimPredicate;
  const keys = Object.keys(node);
  const shapes = ["unconditional", "not", "and", "or", "rel_before", "abs_before", "abs_before_epoch"];
  if (keys.some(key => !shapes.includes(key))) return false;
  const branches = ["unconditional", "not", "and", "or", "rel_before"].filter(key => keys.includes(key)).length
    + Number(keys.includes("abs_before") || keys.includes("abs_before_epoch"));
  if (branches !== 1) return false;
  if ("unconditional" in node) return node.unconditional === true;
  if ("not" in node) return validPredicate(node.not, created, depth + 1);
  if ("and" in node || "or" in node) {
    const children = node.and ?? node.or;
    return Array.isArray(children) && children.length === 2
      && children.every(child => validPredicate(child, created, depth + 1));
  }
  if ("rel_before" in node && !((typeof node.rel_before === "string" && /^\d+$/.test(node.rel_before))
    || (typeof node.rel_before === "number" && Number.isSafeInteger(node.rel_before) && node.rel_before >= 0))) return false;
  if (node.rel_before !== undefined && BigInt(node.rel_before) > MAX_TIME) return false;
  if ("abs_before_epoch" in node && !(typeof node.abs_before_epoch === "string" && /^\d+$/.test(node.abs_before_epoch))) return false;
  if (node.abs_before_epoch !== undefined && BigInt(node.abs_before_epoch) > MAX_TIME) return false;
  if ("abs_before" in node) {
    if (typeof node.abs_before !== "string") return false;
    const timestamp = Date.parse(node.abs_before);
    // Horizon emits expanded ISO years beyond Date's range. The int64 epoch
    // remains authoritative; compare both representations when Date supports it.
    if (!Number.isFinite(timestamp) && (node.abs_before_epoch === undefined
      || !/^\+\d{5,}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(node.abs_before))) return false;
    if (Number.isFinite(timestamp) && node.abs_before_epoch !== undefined
      && BigInt(timestamp) !== BigInt(node.abs_before_epoch) * MILLIS) return false;
  }
  const end = deadline(node, created);
  return end !== null && end >= BigInt(0);
}

const UNREADABLE_CONDITION = "under a condition this page cannot read";

function utcDeadline(time: bigint): string {
  const date = new Date(Number(time));
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
    : "the far future";
}

/** Read the verified condition as a sentence fragment after "Can claim". */
export function predicateWords(predicate: unknown, created: number): string {
  if (!validPredicate(predicate, created)) return UNREADABLE_CONDITION;

  const describe = (node: ClaimPredicate): string => {
    if (node.unconditional) return "at any time";
    if (node.not) {
      if (node.not.unconditional) return "never";
      const limit = deadline(node.not, created);
      return limit === null ? `unless it could claim ${describe(node.not)}` : `from ${utcDeadline(limit)}`;
    }
    if (node.and) return node.and.map(describe).join(" and ");
    if (node.or) return node.or.map(describe).join(" or ");
    const limit = deadline(node, created);
    return limit === null ? UNREADABLE_CONDITION : `before ${utcDeadline(limit)}`;
  };
  return describe(predicate);
}

type ClaimableObservation = Pick<Claimable, "id" | "asset" | "amount" | "sponsor" | "last_modified_time"> &
  Pick<ClaimableDetailRecord, "claimants">;

export function hasClaimableObservationFields<T extends ClaimableDetailRecord>(balance: T): balance is T & ClaimableObservation {
  return Boolean(balance.sponsor) && typeof balance.last_modified_time === "string";
}

type VerifiedClaimConditions = Omit<ClaimableObservation, "claimants"> & {
  claimants: { destination: string; predicate: ClaimPredicate }[];
};

export function assertClaimConditions(balance: ClaimableObservation): asserts balance is VerifiedClaimConditions {
  if (!Array.isArray(balance.claimants) || !balance.claimants.length
    || balance.claimants.some(claimant => !validPredicate(claimant?.predicate, Date.parse(balance.last_modified_time))))
    throw new Error("The claim conditions could not be verified. Try again to request consistent records.");
}

/**
 * Whether the predicate allows a claim at time `t` (ms). `created` anchors
 * relative predicates. Unknown shapes are treated as not claimable.
 */
export function canClaimAt(p: unknown, t: number, created: number): boolean {
  if (!validPredicate(p, created) || !Number.isFinite(t)) return false;
  return evaluatePredicate(p, BigInt(Math.trunc(t)), created);
}

function evaluatePredicate(node: ClaimPredicate, t: bigint, created: number): boolean {
  if (node.unconditional) return true;
  if (node.not) return !evaluatePredicate(node.not, t, created);
  if (Array.isArray(node.and))
    return node.and.every((c) => evaluatePredicate(c, t, created));
  if (Array.isArray(node.or)) return node.or.some((c) => evaluatePredicate(c, t, created));
  const end = deadline(node, created);
  return end !== null && t < end;
}

function boundaries(p: unknown, created: number, out: bigint[] = []): bigint[] {
  if (!p || typeof p !== "object") return out;
  const node = p as ClaimPredicate;
  const end = deadline(node, created);
  if (end !== null && !node.not && !node.and && !node.or) out.push(end);
  if (node.not) boundaries(node.not, created, out);
  for (const c of node.and ?? []) boundaries(c, created, out);
  for (const c of node.or ?? []) boundaries(c, created, out);
  return out;
}

export interface ClaimableClockBalance {
  last_modified_time?: string | null;
  claimants: readonly { predicate?: unknown }[];
}

/** Cache representable predicate boundaries for the loaded balance set. */
export function claimObservationBoundaries(balances: readonly ClaimableClockBalance[] = []): number[] {
  const times = new Set<number>();
  for (const balance of balances) {
    if (!Array.isArray(balance?.claimants)) continue;
    const modified = balance.last_modified_time;
    const created = typeof modified === "string" ? Date.parse(modified) : NaN;
    for (const claimant of balance.claimants) {
      const predicate = claimant?.predicate;
      if (!validPredicate(predicate, created)) continue;
      for (const boundary of boundaries(predicate, created)) {
        const time = Number(boundary);
        if (Number.isSafeInteger(time)) times.add(time);
      }
    }
  }
  return [...times].sort((a, b) => a - b);
}

/** Minute ticks keep relative text current, and a crossed boundary changes eligibility immediately. */
export function claimObservationTimes(boundaries: readonly number[], now: number) {
  const minute = Math.floor(now / 60000) * 60000;
  let low = 0, high = boundaries.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (boundaries[middle] <= now) low = middle + 1;
    else high = middle;
  }
  const nextMinute = minute + 60000;
  return {
    observedAt: Math.max(minute, boundaries[low - 1] ?? minute),
    nextAt: Math.min(nextMinute, boundaries[low] ?? nextMinute),
  };
}

/** Evaluate a union of verified conditions at each exact boundary. */
function windowForPredicates(predicates: readonly ClaimPredicate[], now: number, created: number) {
  const current = BigInt(Math.trunc(now));
  const isOpen = (at: bigint) => predicates.some(predicate => evaluatePredicate(predicate, at, created));
  const open = isOpen(current);
  const times = [...new Set(predicates.flatMap(predicate => boundaries(predicate, created)))]
    .filter(t => t > current)
    .sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  let opensAt: number | null = null,
    closesAt: number | null = null,
    state = open;
  for (const t of times) {
    const next = isOpen(t);
    if (next && !state && opensAt === null) opensAt = Number(t);
    if (!next && state && closesAt === null) closesAt = Number(t);
    state = next;
  }
  return { open, opensAt, closesAt, ever: open || opensAt !== null };
}

/** Claimability now and the next times it changes. */
export function claimWindow(p: unknown, now: number, created: number) {
  if (!validPredicate(p, created))
    throw new Error("The claim conditions could not be verified. Try again to request consistent records.");
  return windowForPredicates([p], now, created);
}

/** A predicate that can never be satisfied, e.g. `not: unconditional`. */
export function neverClaimable(p: unknown, created: number): boolean {
  return validPredicate(p, created) && boundaries(p, created).length === 0 && !canClaimAt(p, 0, created);
}

export type ConditionKind = "unconditional" | "deadline" | "timelock" | "window" | "custom";
export function conditionKind(p: unknown): ConditionKind {
  if (!p || typeof p !== "object") return "custom";
  const node = p as ClaimPredicate;
  if (node.unconditional) return "unconditional";
  if (node.abs_before || node.abs_before_epoch || node.rel_before !== undefined) return "deadline";
  if (node.not && conditionKind(node.not) === "deadline") return "timelock";
  if (
    node.and?.length === 2 &&
    node.and.some((c) => conditionKind(c) === "deadline") &&
    node.and.some((c) => conditionKind(c) === "timelock")
  )
    return "window";
  return "custom";
}

export type BalanceStatus = "open" | "locked" | "lapsed";
export interface BalanceInsight {
  id: string;
  asset: string;
  amount: number;
  modifiedAt: number;
  sponsor: string;
  status: BalanceStatus;
  condition: ConditionKind;
  /** When recipients can no longer claim (open balances), if ever. */
  closesAt: number | null;
  /** When the first recipient can claim (locked balances). */
  opensAt: number | null;
  /** Has a claimant that can never claim (a marker, as in vote-style locks). */
  marker: boolean;
  /** The reserve sponsor is also a claimant with a current or future window. */
  reclaimable: boolean;
  reclaimAt: number | null;
  recipients: string[];
}

/**
 * Recipients are the claimants other than the sponsor that can ever claim.
 * Never-claimable claimants are markers, not recipients. Fallbacks keep a
 * recipient when every claimant is the sponsor or a marker.
 */
export function balanceInsight(b: ClaimableObservation, now: number): BalanceInsight {
  assertClaimConditions(b);
  const modifiedAt = Date.parse(b.last_modified_time);
  const inert = (c: Claimable["claimants"][number]) => neverClaimable(c.predicate, modifiedAt);
  const others = b.claimants.filter((c) => c.destination !== b.sponsor);
  const live = others.filter((c) => !inert(c));
  const recipients = live.length ? live : others.length ? others : b.claimants;
  const window = windowForPredicates(recipients.map(c => c.predicate), now, modifiedAt);
  const status: BalanceStatus = window.open ? "open" : window.ever ? "locked" : "lapsed";
  const sponsorClaim = others.length
    ? b.claimants.find((c) => c.destination === b.sponsor)
    : undefined;
  const sponsorWindow = sponsorClaim
    ? claimWindow(sponsorClaim.predicate, now, modifiedAt)
    : null;
  return {
    id: b.id,
    asset: assetKey(b.asset),
    amount: Number(b.amount) || 0,
    modifiedAt,
    sponsor: b.sponsor,
    status,
    condition: conditionKind(recipients[0]?.predicate),
    closesAt: status === "open" ? window.closesAt : null,
    opensAt: status === "locked" ? window.opensAt : null,
    marker: b.claimants.some(inert),
    reclaimable: !!sponsorWindow?.ever,
    reclaimAt: sponsorWindow
      ? sponsorWindow.open
        ? now
        : sponsorWindow.opensAt
      : null,
    recipients: recipients.map((c) => c.destination),
  };
}

const STEPS = [15, 30, 60, 120, 360, 720, 1440].map((m) => m * 60000);

/** Dashboard model over a window of open balances (newest first or any order). */
export function claimableModel(balances: readonly ClaimableObservation[], now: number) {
  const rows = balances
    .map((b) => balanceInsight(b, now))
    .filter((r) => Number.isFinite(r.modifiedAt));
  const times = rows.map((r) => r.modifiedAt);
  const from = times.length ? Math.min(...times) : null,
    to = times.length ? Math.max(...times) : null;
  const status = { open: 0, locked: 0, lapsed: 0 } as Record<BalanceStatus, number>;
  const conditions = { unconditional: 0, deadline: 0, timelock: 0, window: 0, custom: 0 } as Record<ConditionKind, number>;
  for (const r of rows) {
    status[r.status]++;
    conditions[r.condition]++;
  }

  const group = <K extends string>(key: (r: BalanceInsight) => K) => {
    const map = new Map<K, { key: K; count: number; amount: number }>();
    for (const r of rows) {
      const k = key(r),
        g = map.get(k) ?? { key: k, count: 0, amount: 0 };
      g.count++;
      g.amount += r.amount;
      map.set(k, g);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.amount - a.amount);
  };
  const assets = group((r) => r.asset);
  const sponsors = group((r) => r.sponsor);

  // Timeline: at most ~48 buckets over the sampled span.
  const step =
    from !== null && to !== null
      ? (STEPS.find((s) => (to - from) / s <= 48) ?? Math.ceil((to - from) / (48 * 86400000)) * 86400000)
      : STEPS[2];
  const timeline: { time: number; open: number; locked: number; lapsed: number }[] = [];
  if (from !== null && to !== null) {
    const start = Math.floor(from / step) * step;
    for (let t = start; t <= to; t += step) timeline.push({ time: t, open: 0, locked: 0, lapsed: 0 });
    for (const r of rows) timeline[Math.floor((r.modifiedAt - start) / step)][r.status]++;
  }

  const recipients = new Set(rows.flatMap((r) => r.recipients));
  const claimantCounts = { "1": 0, "2": 0, "3–5": 0, "6+": 0 };
  for (const b of balances) {
    const n = b.claimants.length;
    claimantCounts[n <= 1 ? "1" : n === 2 ? "2" : n <= 5 ? "3–5" : "6+"]++;
  }
  const soon = (list: BalanceInsight[], key: "closesAt" | "opensAt") =>
    list
      .filter((r) => r[key] !== null)
      .sort((a, b) => a[key]! - b[key]!)
      .slice(0, 5);
  return {
    count: rows.length,
    from,
    to,
    step,
    status,
    conditions,
    reclaimable: rows.filter((r) => r.reclaimable).length,
    markers: rows.filter((r) => r.marker).length,
    assets,
    sponsors,
    recipients: recipients.size,
    claimantCounts,
    xlm: rows.filter((r) => r.asset === "native").reduce((n, r) => n + r.amount, 0),
    timeline,
    closingSoon: soon(rows.filter((r) => r.status === "open"), "closesAt"),
    unlockingSoon: soon(rows.filter((r) => r.status === "locked"), "opensAt"),
  };
}
export type ClaimableModel = ReturnType<typeof claimableModel>;

/**
 * One search box, three meanings: an account address finds balances it can
 * claim, CODE:ISSUER finds balances of that asset (both server-side), and any
 * other text filters loaded balances by asset, sponsor or ID.
 */
export function claimableSearch(raw: string) {
  const q = raw.trim();
  if (StrKey.isValidEd25519PublicKey(q))
    return { claimant: q, asset: null, text: "" };
  if (parseIssuedAssetId(q))
    return { claimant: null, asset: q, text: "" };
  if (q.toLowerCase() === "xlm" || q === "native")
    return { claimant: null, asset: "native", text: "" };
  return { claimant: null, asset: null, text: q };
}
