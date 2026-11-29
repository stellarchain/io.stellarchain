import { z } from "zod";

/** The exact timestamp spelling returned for a recorded operation. */
export const recordedOperationTime = z.iso.datetime({ offset: true });

const FRACTION = /\.(\d+)/;

/** Order validated times by instant, retaining precision below a millisecond. */
export function recordedOperationAfter(left: string, right: string): boolean {
  const delta = Date.parse(left.replace(FRACTION, "")) - Date.parse(right.replace(FRACTION, ""));
  if (delta !== 0) return delta > 0;
  const leftFraction = left.match(FRACTION)?.[1] ?? "";
  const rightFraction = right.match(FRACTION)?.[1] ?? "";
  const digits = Math.max(leftFraction.length, rightFraction.length);
  return leftFraction.padEnd(digits, "0") > rightFraction.padEnd(digits, "0");
}
