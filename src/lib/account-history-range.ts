import { dayOffset, validDay } from "./analytics-model";
import { STELLAR_HISTORY_START } from "./chain-history";

/** UTC dates: from inclusive, to exclusive, matching Orion's contract. */
export type AccountHistoryWindow = { from: string; to: string };

/** Convert inclusive dates shown to the user into an API window. */
export function accountCustomRange(from: string, through: string, observedAt: number): AccountHistoryWindow {
  if (!validDay(from) || !validDay(through))
    throw new Error("Enter a valid start and end date.");
  if (from > through) throw new Error("The end date must be on or after the start date.");
  if (from < STELLAR_HISTORY_START)
    throw new Error("Choose a start date on or after 30 September 2015.");
  if (!Number.isFinite(observedAt) || observedAt <= 0)
    throw new Error("The current network time is unavailable. Please try again.");
  if (through > new Date(observedAt).toISOString().slice(0, 10))
    throw new Error("Choose an end date on or before today.");
  return { from, to: dayOffset(through, 1) };
}
