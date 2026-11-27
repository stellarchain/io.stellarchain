"use client";

import { ShieldCheckmark20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, StatusPill } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

/** Stellar · medium. What the board's figures cover: the rolling 24-hour window as a band up to the latest indexed ledger, marked complete or partial. Offers a retry when the summary cannot be read. */
export function ContractCoverageWidget({
  index,
  partial,
  loaded,
  stale,
  error,
  retry,
  latestLedger,
}: {
  index?: number;
  partial: boolean;
  /** A summary has arrived. */
  loaded: boolean;
  /** An error arrived but an earlier summary is still shown. */
  stale: boolean;
  error?: string;
  retry: () => void;
  latestLedger?: number;
}) {
  const tone = error && !stale ? "red" : !loaded ? "neutral" : partial ? "yellow" : "green";
  return (
    <Widget size="medium" index={index} label="Activity coverage">
      <WidgetHeader
        icon={<ShieldCheckmark20Filled />}
        tint={partial ? "var(--ios-orange)" : "var(--ios-green)"}
        title="Coverage"
        subtitle="What these figures cover"
        extra={<StatusPill tone={tone}>{error && !stale ? "Unavailable" : !loaded ? "Loading" : partial ? "Partial" : "Complete"}</StatusPill>}
      />
      <p className="mt-2 text-[12px] leading-[17px] text-secondary">
        Network-wide · activity reflects retained rolling 24h observations.
        {loaded && partial ? " Activity coverage is incomplete." : ""}
        {loaded && error ? " Showing the last successful summary." : ""}
      </p>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className={`relative h-2 overflow-hidden rounded-full bg-fill-secondary ${TIGHT_HIDE}`} aria-hidden>
          <motion.div
            className={cn("absolute inset-y-0 left-0 rounded-full", partial ? "bg-ios-orange" : "bg-ios-green")}
            style={partial ? { backgroundImage: "repeating-linear-gradient(135deg, transparent 0 4px, rgb(0 0 0 / 0.22) 4px 8px)" } : undefined}
            initial={{ width: 0 }}
            animate={{ width: loaded ? "100%" : "0%" }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
          />
        </div>
        <div className="flex min-h-6 items-center justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span>24h ago</span>
          {error ? (
            <span role="status" className="flex items-center gap-1.5">
              Network summary unavailable.
              <button type="button" onClick={retry} className="inline-flex min-h-6 cursor-pointer items-center rounded-sm px-1 font-semibold text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                Try again
              </button>
            </span>
          ) : latestLedger ? (
            <Link href={"/ledgers/" + latestLedger} prefetch={false} className="inline-flex min-h-6 items-center rounded-sm font-mono outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
              now · #{number(latestLedger)}
            </Link>
          ) : (
            <span>now</span>
          )}
        </div>
      </div>
    </Widget>
  );
}
