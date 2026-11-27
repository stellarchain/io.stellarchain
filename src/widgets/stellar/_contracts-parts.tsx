"use client";

// Shared pieces for the contract widgets.
import { motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { useDirectory } from "@/hooks/use-directory";
import { useInvestigations } from "@/hooks/use-investigations";
import { shorten } from "@/lib/stellar-model";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

const R = 40;
// A half ring: the arc is half the circle's circumference.
const ARC = Math.PI * R;
const PATH = `M10 50 A${R} ${R} 0 0 1 90 50`;

/**
 * Hides a secondary line on the smallest phones. Below 420px of board the cell
 * stays square, so at 320px it is 136px tall: room for the header, the figure
 * and the visual, not for the note between them.
 */
export const TIGHT_HIDE = "@max-[340px]:hidden";

/** A half gauge that fills with a spring; the figure sits in its mouth. */
export function HalfGauge({ value, tint, index, children, className }: { value: number | null; tint: string; index?: number; children: ReactNode; className?: string }) {
  const share = value === null ? 0 : Math.min(1, Math.max(0, value / 100));
  // The stagger is for the entrance; a later update glides at once.
  const [entered, setEntered] = useState(false);
  return (
    <div className={cn("relative mx-auto h-[62px] w-[112px]", className)}>
      <svg viewBox="0 0 100 56" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        <path d={PATH} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-fill-secondary" />
        <motion.path
          d={PATH}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          stroke={tint}
          strokeDasharray={ARC}
          initial={{ strokeDashoffset: ARC }}
          animate={{ strokeDashoffset: ARC * (1 - share) }}
          onAnimationComplete={() => setEntered(true)}
          transition={{ delay: entered ? 0 : entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
        />
      </svg>
      <span className="absolute inset-x-0 bottom-0 text-center text-[20px] leading-none font-semibold tracking-tight whitespace-nowrap text-heading">{children}</span>
    </div>
  );
}

/** Green, orange or red by how often calls succeed; neutral when unknown. */
export const successTint = (rate: number | null) =>
  rate === null ? "var(--ant-color-text-quaternary)" : rate >= 95 ? "var(--ios-green)" : rate >= 80 ? "var(--ios-orange)" : "var(--ios-red)";
export const successTone = (rate: number | null) =>
  rate === null ? "bg-fill-tertiary text-secondary" : rate >= 95 ? "bg-ios-green/15 text-ios-green" : rate >= 80 ? "bg-ios-orange/15 text-ios-orange" : "bg-ios-red/15 text-ios-red";

/** A thin track whose fill grows from the left with a spring. `share` is 0 to 1. */
export function Track({ share, tint = "var(--ios-purple)", index, order = 0, className }: { share: number; tint?: string; index?: number; order?: number; className?: string }) {
  // The stagger is for the entrance; a later update glides at once.
  const [entered, setEntered] = useState(false);
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-fill-secondary", className)} aria-hidden>
      <motion.div
        className="h-full rounded-full"
        style={{ background: tint }}
        initial={{ width: 0 }}
        // In half-percent steps: a live share that drifts by a hair on every poll
        // would otherwise keep the bar creeping for a change nobody can see.
        animate={{ width: `${Math.round(Math.min(1, Math.max(0, share)) * 200) / 2}%` }}
        onAnimationComplete={() => setEntered(true)}
        transition={{ delay: entered ? 0 : entranceDelay(index) + order * 0.05, type: "spring", stiffness: 120, damping: 22 }}
      />
    </div>
  );
}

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
