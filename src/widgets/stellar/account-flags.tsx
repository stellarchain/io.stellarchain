"use client";

import { Flag20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import { accountFlagState } from "@/lib/account-detail-read";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { entranceDelay, HERO, UNIT } from "./_parts";

export type AccountFlag = { key: string; label: string; short: string; on: string; off: string; restrictive?: boolean };

/** Stellar · medium. The four issuer flags as lamps: how many are on, and which. Hover a lamp to read what that flag means for holders. */
export function AccountFlagsWidget({ index, flags, state, className }: { index?: number; flags: readonly AccountFlag[]; state?: Record<string, boolean | undefined>; className?: string }) {
  const [focus, setFocus] = useState<string | null>(null);
  // A flag the response did not carry is not "off": it is counted and lit as unreported.
  const read = (flag: AccountFlag) => accountFlagState(state, flag.key);
  const on = flags.filter((flag) => read(flag) === "on");
  const unreported = flags.filter((flag) => read(flag) === "unreported").length;
  const shown = flags.find((flag) => flag.key === focus);
  const shownState = shown && read(shown);
  return (
    <Widget size="medium" index={index} label="Issuer flags" className={className}>
      <WidgetHeader icon={<Flag20Filled />} tint="var(--ios-pink)" title="Issuer flags" subtitle="How this account's own assets can be held" />
      <div className="mt-2.5 flex items-baseline gap-1">
        {unreported === flags.length ? <span className={HERO}>—</span> : <AnimatedNumber value={on.length} className={HERO} />}
        <span className={UNIT}>{unreported === flags.length ? "not reported" : unreported ? `on · ${unreported} not reported` : `of ${flags.length} on`}</span>
      </div>
      <p className="mt-1 line-clamp-2 min-h-8 text-[11px] leading-4 text-tertiary @max-[419px]:hidden">
        {shown
          ? shownState === "unreported" ? "The source did not report this flag, so it is not known to be off." : shownState === "on" ? shown.on : shown.off
          : on.length ? on.map((flag) => flag.label).join(" · ")
            : unreported ? "The source did not report every flag, so the issuer's controls are not fully known."
              : "No issuer control is set: anyone can hold its assets, and nothing can be frozen or clawed back."}
      </p>
      <ul className="mt-auto grid grid-cols-2 gap-1.5 @min-[420px]:grid-cols-4" onMouseLeave={() => setFocus(null)}>
        {flags.map((flag, i) => {
          const flagState = read(flag), lit = flagState === "on";
          return (
            <motion.li
              key={flag.key}
              tabIndex={0}
              onMouseEnter={() => setFocus(flag.key)}
              onFocus={() => setFocus(flag.key)}
              onBlur={() => setFocus(null)}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 220, damping: 24 }}
              aria-label={`${flag.label}: ${flagState === "unreported" ? "not reported" : flagState}`}
              className={cn(
                "flex h-7 min-w-0 items-center gap-1.5 rounded-[10px] px-2 @min-[420px]:h-9 text-[11px] leading-none font-medium outline-none transition-colors duration-mid focus-visible:ring-2 focus-visible:ring-ios-blue",
                lit ? (flag.restrictive ? "bg-ios-red/15 text-ios-red" : "bg-ios-green/15 text-ios-green")
                  : flagState === "off" ? "bg-fill-quaternary text-tertiary" : "border border-dashed border-[var(--ant-color-split)] text-tertiary",
              )}
            >
              {flagState === "unreported"
                ? <span className="shrink-0" aria-hidden>?</span>
                : <span className={cn("size-1.5 shrink-0 rounded-full", lit ? "bg-current" : "bg-fill")} aria-hidden />}
              <span className="truncate">{flag.short}</span>
            </motion.li>
          );
        })}
      </ul>
    </Widget>
  );
}
