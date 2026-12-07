/**
 * A transaction's memo as its record states it. Only `memo_type: "none"` says
 * there is no memo; a record without the field leaves the memo unknown.
 */
export type MemoReading =
  | { state: "none" }
  | { state: "unavailable" }
  | { state: "present"; value: string | null; type: string | null };

export function memoReading(type: unknown, value: unknown): MemoReading {
  const memo = typeof value === "string" && value !== "" ? value : null;
  if (type === "none") return { state: "none" };
  if (typeof type === "string" && type !== "") return { state: "present", value: memo, type };
  return memo === null ? { state: "unavailable" } : { state: "present", value: memo, type: null };
}
