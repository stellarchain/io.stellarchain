"use client";

import { History20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { relativeTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const DAY = 86400000;

/** Stellar · small. When the contract was last observed being called, on a 24-hour band with a NOW edge; the marker slides to the call's place, or rests at the far end when it is older than a day. */
export function ContractLastCallWidget({ index, lastSeenAt, now }: { index?: number; lastSeenAt?: string; now: number }) {
  const at = lastSeenAt ? Date.parse(lastSeenAt) : NaN;
  const known = Number.isFinite(at) && now > 0;
  const age = known ? Math.max(0, now - at) : null;
  // 0 is a day ago or more, 1 is now.
  // In half-percent steps: a marker that tracks the clock exactly is re-animated
  // every second for a movement nobody can see.
  const place = age === null ? 0 : Math.round(Math.max(0, 1 - age / DAY) * 200) / 200;
  const recent = age !== null && age <= DAY;
  return (
    <Widget size="small" index={index} label="Last observed call">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-blue)" title="Last call" subtitle="Observed" />
      <div className="mt-2.5">
        <span className={`${HERO} block truncate tabular`}>{known ? relativeTime(lastSeenAt!, now) : "—"}</span>
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>
        {Number.isFinite(at)
          ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
          : "Time unavailable"}
      </p>
      <div className="mt-auto flex flex-col gap-1.5" aria-hidden>
        <div className="relative h-2 rounded-full bg-fill-secondary">
          {known && (
            <>
              <motion.span
                className="absolute inset-y-0 right-0 rounded-full bg-ios-blue/35"
                initial={{ width: 0 }}
                animate={{ width: `${(1 - place) * 100}%` }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }}
              />
              <motion.span
                className={`absolute top-1/2 size-3 -translate-y-1/2 rounded-full ring-2 ring-[var(--widget-surface)] ${recent ? "bg-ios-blue" : "bg-[var(--ant-color-text-tertiary)]"}`}
                initial={{ left: "100%", x: "-100%" }}
                animate={{ left: `${place * 100}%`, x: `${-place * 100}%` }}
                transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }}
              />
            </>
          )}
        </div>
        <div className="flex justify-between text-[10px] leading-none text-tertiary">
          <span>{recent || !known ? "24h ago" : "over a day"}</span>
          <span>now</span>
        </div>
      </div>
    </Widget>
  );
}
