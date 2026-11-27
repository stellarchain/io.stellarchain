"use client";

import { Live20Filled } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import type { ActiveAccount } from "@/lib/record-filters";
import { relativeTime, shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PLAIN_HERO_ROW } from "./_accounts-parts";
import { HERO, META, Placeholder } from "./_parts";

const FACES = 6;

/** Stellar · small. The account that sent the newest transaction and how long ago, over the faces of the latest senders; each new sender springs in from the left. */
export function AccountLiveLatestWidget({ index, latest, now, loading, className }: { index?: number; /** Source accounts, most recently seen first. */ latest: ActiveAccount[]; now: number; loading: boolean; className?: string }) {
  const newest = latest[0];
  return (
    <Widget size="small" index={index} label="Newest source account" className={className}>
      <WidgetHeader icon={<Live20Filled />} tint="var(--ios-green)" title="Latest sender" subtitle="As it lands" />
      <p className={PLAIN_HERO_ROW}>
        <span className={cn(HERO, "truncate")}>{newest ? (now > 0 ? relativeTime(newest.last_seen, now) : "—") : loading ? <Placeholder className="h-7 w-16" /> : "—"}</span>
      </p>
      {newest ? (
        <Link href={`/accounts/${newest.id}`} prefetch={false} className={cn(META, "inline-flex min-h-6 w-fit items-center rounded-sm font-mono text-secondary outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue")}>
          {shorten(newest.id, 4)}
        </Link>
      ) : (
        <p className={META}>{loading ? "Waiting for the stream…" : "Live window unavailable"}</p>
      )}
      <div className="mt-auto flex h-8 items-center gap-1.5 overflow-hidden" aria-hidden>
        <AnimatePresence mode="popLayout" initial={false}>
          {latest.slice(0, FACES).map((source, i) => (
            <motion.span
              key={source.id}
              layout
              initial={{ opacity: 0, scale: 0.4, x: -12 }}
              animate={{ opacity: 1 - i * 0.13, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.4 }}
              transition={{ type: "spring", stiffness: 320, damping: 36 }}
              className={cn("grid shrink-0 place-items-center rounded-full", i === 0 && "ring-2 ring-ios-green ring-offset-2 ring-offset-widget-surface")}
            >
              <AccountIdenticon id={source.id} size="sm" />
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </Widget>
  );
}
