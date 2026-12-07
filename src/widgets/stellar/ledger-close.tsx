"use client";

import { Clock20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { TARGET_CLOSE_MS } from "@/lib/overview-pulse";
import { Track } from "./_parts";
import { FigureTile, reading } from "./figure-tile";
import { shortKey } from "./validators-parts";

const TARGET = TARGET_CLOSE_MS / 1000;
/** The track runs to twice the target, so an on-time close sits at its middle. */
const SCALE = TARGET * 2;

/** The validator whose proposed value a ledger closed on, as its header names it. */
export interface LedgerLeader {
  key: string;
  name: string | null;
  organisation: string | null;
}

/**
 * Stellar · small. Seconds between the previous ledger's close and this one, on a track with the 5-second target marked; a slow close
 * turns orange. Under the figure, the validator that led the close, when the header names one; it opens the validators page at that validator.
 */
export function LedgerCloseWidget({
  index,
  seconds,
  loading,
  leader,
}: {
  index?: number;
  /** Null when the previous ledger's close time is unavailable. */
  seconds: number | null;
  loading: boolean;
  leader?: LedgerLeader | null;
}) {
  const slow = seconds !== null && seconds > TARGET * 1.2;
  const delta = seconds === null ? null : seconds - TARGET;
  return (
    <FigureTile
      index={index}
      label="Close interval"
      icon={<Clock20Filled />}
      tint={slow ? "var(--ios-orange)" : "var(--ios-blue)"}
      title="Close time"
      subtitle={`Target ${TARGET}s`}
      figure={reading(seconds, loading, "Previous close unavailable")}
      format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
      unit="s"
      note={loading || delta === null ? "Reading the previous close" : Math.abs(delta) < 0.005 ? "On target" : `${Math.abs(delta).toFixed(2)}s ${delta > 0 ? "over" : "under"} target`}
    >
      {leader && (
        <p className="truncate text-[11px] leading-[18px] text-tertiary" data-slot="ledger-leader">
          Led by{" "}
          <NavigationLink
            href={`/validators?q=${leader.key}`}
            title={`${leader.name ?? leader.key}${leader.organisation ? `, ${leader.organisation}` : ""}: the validator whose proposed value this ledger closed on`}
            className="rounded-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue"
          >
            {leader.name ?? shortKey(leader.key)}
          </NavigationLink>
        </p>
      )}
      <div className="mt-auto flex flex-col gap-1.5">
        <Track share={seconds === null ? null : seconds / SCALE} tint={slow ? "var(--ios-orange)" : "var(--ios-blue)"} index={index} marker={0.5} />
        <div className="flex justify-between text-[11px] leading-none text-tertiary tabular">
          <span>0s</span>
          <span>{TARGET}s</span>
          <span>{SCALE}s</span>
        </div>
      </div>
    </FigureTile>
  );
}
