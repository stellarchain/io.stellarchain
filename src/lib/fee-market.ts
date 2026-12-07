/**
 * The fee market as `fee_stats` publishes it: what transactions were charged
 * and what they offered, per operation, over the most recent ledgers. Fees stay
 * exact stroop strings and are compared as integers; floating point is used
 * only for the capacity share and for bar lengths.
 */

import { formatUtcDay } from "./date-format";
import { UTC_DAY_MS } from "./utc-day";

export const FEE_LEVELS = ["min", "p10", "p20", "p30", "p40", "p50", "p60", "p70", "p80", "p90", "p95", "p99", "max"] as const;
export type FeeLevel = (typeof FEE_LEVELS)[number];
/** One side of the market: a ladder that never steps down from `min` to `max`, and the most common value. */
export type FeeLadder = Readonly<Record<FeeLevel | "mode", string>>;

export interface FeeMarket {
  /** The newest ledger the statistics cover. */
  lastLedger: string | null;
  /** That ledger's base fee per operation, in stroops. */
  baseFee: string | null;
  /** Share of the ledger limit that recent ledgers used; 1 is full. */
  capacity: number | null;
  /** The fee charged per operation. */
  charged: FeeLadder | null;
  /** The maximum fee offered per operation: the bid. */
  bid: FeeLadder | null;
}

/** A non-negative integer that fits a signed 64-bit amount, as its canonical decimal string. */
function stroops(value: unknown): string | null {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  return typeof value === "string" && /^\d{1,19}$/.test(value) ? BigInt(value).toString() : null;
}

/** Keep exact fee ranks that agree with every other reported rank in the population. */
export function readOrderedFeeLevels(source: Readonly<Record<string, unknown>>, allowNumbers = false) {
  const observed = FEE_LEVELS.map(level => {
    const value = source[level];
    return allowNumbers || typeof value === "string" ? stroops(value) : null;
  });
  const exact = observed.map(fee => fee === null ? null : BigInt(fee));
  return Object.fromEntries(FEE_LEVELS.map((level, index) => {
    const fee = exact[index];
    const contradicted = fee !== null && exact.some((other, otherIndex) =>
      other !== null && ((otherIndex < index && other > fee) || (otherIndex > index && other < fee)));
    return [level, contradicted ? null : observed[index]];
  })) as Record<FeeLevel, string | null>;
}

/** The recent fee ladder requires every rank and a mode within its range. */
function ladder(value: unknown): FeeLadder | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const steps = readOrderedFeeLevels(source, true);
  const mode = stroops(source.mode);
  if (mode === null || steps.min === null || steps.max === null || Object.values(steps).includes(null)) return null;
  if (BigInt(mode) < BigInt(steps.min) || BigInt(mode) > BigInt(steps.max)) return null;
  return { ...steps, mode } as FeeLadder;
}

/** The reported fee_stats usage share. Horizon can report usage above the configured limit. */
export function readFeeCapacityUsage(value: unknown): number | null {
  const usage = typeof value === "number" ? value : typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
  return usage >= 0 && Number.isFinite(usage * 100) ? Math.max(0, usage) : null;
}

/** Reads a `fee_stats` response. Anything missing or malformed reads as unavailable, never as zero. */
export function readFeeMarket(value: unknown): FeeMarket {
  const source = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return {
    lastLedger: stroops(source.last_ledger),
    baseFee: stroops(source.last_ledger_base_fee),
    capacity: readFeeCapacityUsage(source.ledger_capacity_usage),
    charged: ladder(source.fee_charged),
    bid: ladder(source.max_fee),
  };
}

/** A refresh follows every sixth ledger, about half a minute apart: past this age more than two were missed. */
export const FEE_STATS_MAX_AGE_MS = 90_000;

/** A successful read replaces the reading and its time, and clears an earlier failure. */
export const feeStatsRead = <T>(fees: T, at: number) => ({ fees, feesAt: at, feesFailed: false });

/** A failed refresh keeps the last reading and its time, and records that it was not replaced. */
export const feeStatsFailed = <S extends { feesFailed: boolean }>(state: S): S => (state.feesFailed ? state : { ...state, feesFailed: true });

export interface FeeStatsAsOf {
  /** `14:30:47 UTC`, or `6 Dec 23:41 UTC` for a reading from an earlier UTC day. */
  time: string;
  /** Why the reading is dated, and its exact time. */
  detail: string;
}

/**
 * The time a kept reading must be shown with, or null while it is current or
 * nothing has been read. A failed refresh keeps the last reading, and nothing
 * refreshes it while the tab is hidden or offline: it then describes an earlier
 * moment and is never shown as the present.
 */
export function feeStatsAsOf({ readAt, failed, now }: { readAt: number; failed: boolean; now: number }): FeeStatsAsOf | null {
  const read = new Date(readAt);
  if (!(readAt > 0) || Number.isNaN(read.getTime())) return null;
  if (!failed && !(now - readAt > FEE_STATS_MAX_AGE_MS)) return null;
  const iso = read.toISOString();
  const today = Math.floor(readAt / UTC_DAY_MS) === Math.floor(Math.max(now, readAt) / UTC_DAY_MS);
  return {
    time: today ? `${iso.slice(11, 19)} UTC` : `${formatUtcDay(readAt)} ${iso.slice(11, 16)} UTC`,
    detail: `${failed ? "The latest refresh of the fee statistics failed" : "The fee statistics have not been refreshed"}. Last read ${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC.`,
  };
}

/** `1234567` as `1,234,567`, without passing through a floating-point number. */
export const groupDigits = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** From this share of the ledger limit, ledgers are filling; from the next, they are full. */
export const FEE_PRESSURE = { busy: 0.6, full: 0.95 } as const;
export type FeePressureLevel = "calm" | "busy" | "elevated" | "full";
export interface FeePressure {
  level: FeePressureLevel;
  /** One sentence made only of the published figures. */
  detail: string;
}

/**
 * How contested inclusion is, from two published facts: how full recent
 * ledgers were, and whether the median fee charged is above the base fee.
 * Full ledgers rank first, then a median above base, then filling ledgers.
 * Null when neither fact is available.
 */
export function feePressure(market: FeeMarket): FeePressure | null {
  const { capacity, charged, baseFee } = market;
  const zero = BigInt(0);
  const difference = charged && baseFee ? BigInt(charged.p50) - BigInt(baseFee) : null;
  if (capacity === null && difference === null) return null;
  const used = capacity === null ? null : `Recent ledgers used ${Math.round(capacity * 100)}% of their limit`;
  if (capacity !== null && capacity >= FEE_PRESSURE.full) return { level: "full", detail: `${used}. When ledgers are full, inclusion goes to the highest bids.` };
  if (difference !== null && difference > zero) return { level: "elevated", detail: `The median fee charged, ${groupDigits(charged!.p50)} stroops, is above the base fee of ${groupDigits(baseFee!)}.${used ? ` ${used}.` : ""}` };
  const level = capacity !== null && capacity >= FEE_PRESSURE.busy ? "busy" : "calm";
  if (difference !== null && difference < zero) return {
    level,
    detail: `${used ? `${used}. ` : ""}The median fee charged, ${groupDigits(charged!.p50)} stroops, is below the latest base fee of ${groupDigits(baseFee!)}.`,
  };
  const atBase = difference === zero ? `the median fee charged is the base fee of ${groupDigits(baseFee!)} stroops` : null;
  const detail = used && atBase ? `${used}; ${atBase}.` : used ? `${used}.` : `${atBase![0].toUpperCase()}${atBase!.slice(1)}.`;
  return { level, detail };
}

/** The urgency levels a fee is suggested for, and the percentile of charged fees each one reads. */
export const FEE_URGENCIES = [
  { id: "economy", label: "Economy", level: "p50" },
  { id: "standard", label: "Standard", level: "p90" },
  { id: "urgent", label: "Urgent", level: "p99" },
] as const satisfies readonly { id: string; label: string; level: FeeLevel }[];
export interface FeeSuggestion {
  id: (typeof FEE_URGENCIES)[number]["id"];
  label: string;
  level: FeeLevel;
  /** The bid per operation, in stroops. */
  stroops: string;
  /** The percentile was at or below the base fee, so the base fee stands. */
  atBase: boolean;
}

/**
 * A bid per operation for each urgency: the higher of the base fee and the fee
 * charged at that urgency's percentile over the ledgers the statistics cover.
 * A bid is a ceiling; the network charges what inclusion required. Null unless
 * both the base fee and the charged ladder are published.
 */
export function suggestFees(market: FeeMarket): FeeSuggestion[] | null {
  const { charged, baseFee } = market;
  if (!charged || !baseFee) return null;
  const base = BigInt(baseFee);
  return FEE_URGENCIES.map((urgency) => {
    const fee = BigInt(charged[urgency.level]);
    return { ...urgency, stroops: (fee > base ? fee : base).toString(), atBase: fee <= base };
  });
}

/** Where a fee sits between `low` and `high` on a logarithmic axis, 0 to 1. For bar lengths only. */
export function feeShare(value: string, low: string, high: string): number {
  const position = (fee: string) => Math.log10(Math.max(1, Number(fee)));
  const from = position(low),
    span = position(high) - from;
  return span > 0 ? Math.min(1, Math.max(0, (position(value) - from) / span)) : 0;
}
