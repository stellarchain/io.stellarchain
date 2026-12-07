"use client";

// Shared pieces for the contract widgets.
import { useDirectory } from "@/hooks/use-directory";
import { useInvestigations } from "@/hooks/use-investigations";
import { shorten } from "@/lib/stellar-model";

export { successTint, successTone, TIGHT_HIDE } from "./_parts";

/** A contract's display name: the reader's own label, else the directory's, else the short address. */
export function useContractNames() {
  const personal = useInvestigations().labels,
    directory = useDirectory().index;
  return (id: string) => {
    const own = personal["contract:" + id],
      listed = directory?.addresses.get(id);
    return { name: own || listed?.label || shorten(id, 4), labelled: !!(own || listed?.label) };
  };
}

/** Compact figure for a count that may be a bigint. */
export const safeNumber = (value: bigint | number | null | undefined) =>
  value === null || value === undefined ? null : typeof value === "bigint" ? (value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null) : Number.isFinite(value) ? value : null;
