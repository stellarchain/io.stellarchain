"use client";

import { Flag20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, UNIT } from "./_parts";

export type AccountFlag = { key: string; label: string; short: string; on: string; off: string; restrictive?: boolean };

/** Stellar · medium. The four issuer flags as lamps: how many are on, and which. Hover a lamp to read what that flag means for holders. */
export function AccountFlagsWidget({ index, flags, state, className }: { index?: number; flags: readonly AccountFlag[]; state?: Record<string, boolean | undefined>; className?: string }) {
  const [focus, setFocus] = useState<string | null>(null);
  const on = flags.filter((flag) => !!state?.[flag.key]);
  const shown = flags.find((flag) => flag.key === focus);
  return (
    <Widget size="medium" index={index} label="Issuer flags" className={className}>
      <WidgetHeader icon={<Flag20Filled />} tint="var(--ios-pink)" title="Issuer flags" subtitle="How this account's own assets can be held" />
      <div className="mt-2.5 flex items-baseline gap-1">
        <AnimatedNumber value={on.length} className={HERO} />
        <span className={UNIT}>of {flags.length} on</span>
      </div>
      <p className="mt-1 line-clamp-2 min-h-8 text-[11px] leading-4 text-tertiary @max-[419px]:hidden">
        {shown ? (state?.[shown.key] ? shown.on : shown.off) : on.length ? on.map((flag) => flag.label).join(" · ") : "No issuer control is set: anyone can hold its assets, and nothing can be frozen or clawed back."}
      </p>
      <ul className="mt-auto grid grid-cols-2 gap-1.5 @min-[420px]:grid-cols-4" onMouseLeave={() => setFocus(null)}>
        {flags.map((flag, i) => {
          const lit = !!state?.[flag.key];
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
              aria-label={`${flag.label}: ${lit ? "on" : "off"}`}
              className={cn(
                "flex h-7 min-w-0 items-center gap-1.5 rounded-[10px] px-2 @min-[420px]:h-9 text-[11px] leading-none font-medium outline-none transition-colors duration-mid focus-visible:ring-2 focus-visible:ring-ios-blue",
                lit ? (flag.restrictive ? "bg-ios-red/15 text-ios-red" : "bg-ios-green/15 text-ios-green") : "bg-fill-quaternary text-tertiary",
              )}
            >
              <span className={cn("size-1.5 shrink-0 rounded-full", lit ? "bg-current" : "bg-fill")} aria-hidden />
              <span className="truncate">{flag.short}</span>
            </motion.li>
          );
        })}
      </ul>
    </Widget>
  );
}
