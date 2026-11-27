// Shared readings for the claimable-balance widgets.
import type { BalanceStatus, ClaimableModel, ConditionKind } from "@/lib/claimable-insights";

export type ClaimModel = ClaimableModel;

/** A recipient's claim status: blue can be claimed now, teal opens later, grey has lapsed. */
export const CLAIM_STATUS: Record<BalanceStatus, { label: string; color: string; note: string }> = {
  open: { label: "Claimable now", color: "var(--ios-blue)", note: "A recipient can claim today" },
  locked: { label: "Time-locked", color: "var(--ios-teal)", note: "Opens for recipients later" },
  lapsed: { label: "Lapsed", color: "var(--ant-color-text-quaternary)", note: "No recipient claim window remains" },
};
export const CLAIM_STATUSES = ["open", "locked", "lapsed"] as const;
export const CLAIM_CONDITIONS: Record<ConditionKind, string> = {
  unconditional: "Unconditional",
  deadline: "Claim before a deadline",
  timelock: "Claim after a date",
  window: "Claim within a window",
  custom: "Custom predicate",
};

export const claimPct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
/** A duration as one short unit: minutes, hours, days, months or years. */
export const claimSpan = (ms: number) => {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = ms / 3600000,
    days = hours / 24;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)}h`;
  if (days < 60) return `${Math.round(days)}d`;
  return days < 730 ? `${Math.round(days / 30.44)}mo` : `${(days / 365.25).toFixed(1)}y`;
};
export const claimUntil = (time: number, now: number) => (!Number.isFinite(new Date(time).getTime()) ? "Distant future" : time <= now ? "now" : "in " + claimSpan(time - now));
export const claimClock = (time: number, step: number) =>
  new Date(time).toLocaleString("en-GB", {
    ...(step >= 86400000 ? { day: "numeric", month: "short", ...(step >= 30 * 86400000 ? { year: "2-digit" } : {}) } : { hour: "2-digit", minute: "2-digit" }),
    timeZone: "UTC",
  });
