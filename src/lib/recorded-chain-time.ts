import { z } from "zod";
import { validDay } from "./utc-day";

/** The exact timestamp spelling returned for a recorded chain event. */
export const recordedChainTime = z.iso.datetime({ offset: true });

function recordedUtcTime(value: unknown): string | null {
  const time = recordedChainTime.safeParse(value);
  if (!time.success) return null;
  const timestamp = Date.parse(time.data);
  if (!Number.isFinite(timestamp)) return null;
  const utc = new Date(timestamp).toISOString();
  return validDay(utc.slice(0, 10)) ? utc : null;
}

/** Derive a UTC calendar day from an admitted chain timestamp. */
export function recordedUtcDay(value: unknown): string | null {
  return recordedUtcTime(value)?.slice(0, 10) ?? null;
}

/** Derive the hour key used by UTC activity filters. */
export function recordedUtcHour(value: unknown): string | null {
  return recordedUtcTime(value)?.slice(0, 13) ?? null;
}

const FRACTION = /\.(\d+)/;

/** Compare validated times by instant, retaining precision below a millisecond. */
function compareRecordedChainTime(left: string, right: string): number {
  const delta = Date.parse(left.replace(FRACTION, "")) - Date.parse(right.replace(FRACTION, ""));
  if (delta !== 0) return delta;
  const leftFraction = left.match(FRACTION)?.[1] ?? "";
  const rightFraction = right.match(FRACTION)?.[1] ?? "";
  const digits = Math.max(leftFraction.length, rightFraction.length);
  const a = leftFraction.padEnd(digits, "0"), b = rightFraction.padEnd(digits, "0");
  return a === b ? 0 : a < b ? -1 : 1;
}

export function recordedChainTimeAfter(left: string, right: string): boolean {
  return compareRecordedChainTime(left, right) > 0;
}

export function sameRecordedChainTime(left: string, right: string): boolean {
  return compareRecordedChainTime(left, right) === 0;
}
