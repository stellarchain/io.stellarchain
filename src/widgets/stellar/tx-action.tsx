"use client";

import { ArrowRight16Filled, Dismiss16Filled, Play20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { Address } from "@/components/explorer/address";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { entranceDelay, Placeholder } from "./_parts";

function Party({ id, role }: { id: string; role: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <AccountIdenticon id={id} size="sm" />
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[11px] text-tertiary">{role}</div>
        <Address id={id} className="max-w-full text-heading [&_.font-mono]:font-medium [&_[data-slot=avatar]]:hidden" />
      </div>
    </div>
  );
}

/** Stellar · medium. What the transaction did, in one sentence, over its participants: the source, a line that runs to the destination or contract, and a red stop when the operations did not commit. */
export function TxActionWidget({
  index,
  loading,
  successful,
  sentence,
  from,
  to,
  toRole = "Destination",
  more = 0,
  subtitle = "Decoded from the first operation",
  className,
}: {
  index?: number;
  loading: boolean;
  successful: boolean | undefined;
  /** The decoded action, or a note that operation details are unavailable. */
  sentence: ReactNode;
  from: string;
  /** The destination account or the contract, when the first operation names one. */
  to?: string | null;
  toRole?: string;
  /** Operations after the first. */
  more?: number;
  /** Where the sentence was decoded from, shown while the outcome is not a failure. */
  subtitle?: string;
  className?: string;
}) {
  const delay = entranceDelay(index);
  const committed = successful === true;
  const failed = successful === false;
  const outcomeLabel = committed ? subtitle : failed ? "Attempted · did not commit" : "Execution result unavailable";
  return (
    <Widget size="medium" index={index} label="Action" className={className}>
      <WidgetHeader
        icon={<Play20Filled />}
        tint="var(--ios-blue)"
        title="Action"
        subtitle={outcomeLabel}
        extra={more > 0 ? <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-fill-tertiary px-2 text-[11px] font-semibold text-secondary tabular">+{more} more</span> : undefined}
      />
      {/* The sentence is the figure: centred between the header and the route, larger when the cell is wide. */}
      <div className="@container flex min-h-0 min-w-0 flex-1 items-center py-1.5">
        <div className="line-clamp-2 min-w-0 text-[15px] leading-5 font-semibold tracking-tight text-heading [overflow-wrap:anywhere] @min-[520px]:text-[20px] @min-[520px]:leading-7 [&_a]:font-semibold [&_[data-slot=avatar]]:hidden">
          {loading ? <Placeholder className="h-5 w-48" /> : sentence}
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <Party id={from} role="Source" />
        <div className="relative mx-1 h-[3px] min-w-6 flex-1 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
          {(committed || failed) && (
            <motion.div className={cn("h-full rounded-full", committed ? "bg-ios-blue" : "bg-ios-red")} initial={{ width: 0 }} animate={{ width: committed ? "100%" : "50%" }} transition={{ delay, duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
          )}
          {/* Hidden by CSS for a reader who prefers reduced motion, not left out: the server cannot know the preference. */}
          {committed && (
            <motion.span
              className="absolute inset-y-0 w-8 rounded-full bg-gradient-to-r from-transparent via-white/80 to-transparent motion-reduce:hidden"
              initial={{ left: "-20%" }}
              animate={{ left: "110%" }}
              transition={{ delay: delay + 0.5, duration: 1.2, ease: "easeInOut" }}
            />
          )}
        </div>
        <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-white", committed ? "bg-ios-blue" : failed ? "bg-ios-red" : "bg-fill-secondary")} aria-hidden>
          {committed ? <ArrowRight16Filled className="size-3.5" /> : failed ? <Dismiss16Filled className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current text-tertiary" />}
        </span>
        {to ? (
          <Party id={to} role={toRole} />
        ) : (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[11px] text-tertiary">Target</div>
            <div className="truncate text-[12px] font-medium text-secondary">{loading ? "Loading…" : "The ledger"}</div>
          </div>
        )}
      </div>
    </Widget>
  );
}
