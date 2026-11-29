import { z } from "zod";

/** The exact timestamp spelling returned for a recorded chain event. */
export const recordedChainTime = z.iso.datetime({ offset: true });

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
