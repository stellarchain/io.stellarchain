"use client";

import { History20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number, relativeTime, utcDateTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { PLAIN_HERO_ROW } from "./_accounts-parts";
import { entranceDelay, HERO, META } from "./_parts";

const MINUTE = 60_000;
// The strip runs from a minute ago to five years ago on a log scale.
const NEAR = Math.log10(MINUTE),
  FAR = Math.log10(5 * 365 * 24 * 60 * MINUTE);
const MARKS = [
  ["1h", 60 * MINUTE],
  ["1d", 24 * 60 * MINUTE],
  ["1mo", 30 * 24 * 60 * MINUTE],
  ["1y", 365 * 24 * 60 * MINUTE],
] as const;
const place = (age: number) => Math.min(100, Math.max(0, ((Math.log10(Math.max(MINUTE, age)) - NEAR) / (FAR - NEAR)) * 100));

/** Stellar · small. When the account last did something, as a marker on a log-scale strip from a minute to five years ago; the marker cools from green to grey with age. The ledger that last changed the account entry is linked under it. */
export function AccountRecencyWidget({ index, at, now, fromOperation, ledger }: { index?: number; at: Date | null; now: number; fromOperation: boolean; /** The ledger that last modified the account entry. */ ledger?: number }) {
  const age = at && now > 0 ? Math.max(0, now - at.getTime()) : null;
  // In half-percent steps, so the marker is not re-animated on every clock tick.
  const position = age === null ? null : Math.round(place(age) * 2) / 2;
  const tint = age === null ? "var(--ant-color-text-quaternary)" : age < 24 * 60 * MINUTE ? "var(--ios-green)" : age < 30 * 24 * 60 * MINUTE ? "var(--ios-yellow)" : age < 365 * 24 * 60 * MINUTE ? "var(--ios-orange)" : "var(--ant-color-text-tertiary)";
  return (
    // One name on every tab; the subtitle says which record the time comes from.
    <Widget size="small" index={index} label="Last activity">
      <WidgetHeader
        icon={<History20Filled />}
        tint="var(--ios-indigo)"
        title={<span title={fromOperation ? "Latest operation in loaded account history" : "Account record modification time"}>Last activity</span>}
        subtitle={fromOperation ? "Latest operation" : "Account entry change"}
      />
      <div className={PLAIN_HERO_ROW}>
        <span className={`${HERO} truncate`}>{at && now > 0 ? <time dateTime={at.toISOString()} title={utcDateTime(at.getTime())}>{relativeTime(at.toISOString(), now)}</time> : "—"}</span>
      </div>
      <p className={`${META} shrink-0`}>
        {at
          ? at.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) + " · " + at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
          : "Timestamp unavailable"}
      </p>
      {ledger ? (
        <Link
          href={"/ledgers/" + ledger}
          prefetch={false}
          title="The ledger that last changed this account entry"
          className={`${META} -my-[3px] inline-flex min-h-6 w-fit max-w-full items-center rounded-sm text-secondary outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue`}
        >
          <span className="truncate">Entry changed in #{number(ledger)}</span>
        </Link>
      ) : null}
      <div className="mt-auto flex flex-col gap-1.5" aria-hidden>
        <div className="relative h-2 rounded-full bg-fill-secondary">
          {MARKS.map(([label, span]) => (
            <span key={label} className="absolute top-0 h-2 w-px bg-[var(--ant-color-text-quaternary)]" style={{ left: `${place(span)}%` }} />
          ))}
          {position !== null && (
            <motion.span
              className="absolute top-1/2 size-3 -translate-y-1/2 rounded-full ring-2 ring-[var(--widget-surface)]"
              style={{ background: tint, marginLeft: -6 }}
              initial={{ left: "0%", opacity: 0 }}
              animate={{ left: `${position}%`, opacity: 1 }}
              transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 18 }}
            />
          )}
        </div>
        <div className="relative h-2.5 text-[9px] leading-none text-tertiary">
          <span className="absolute left-0">now</span>
          {MARKS.map(([label, span]) => (
            <span key={label} className="absolute -translate-x-1/2" style={{ left: `${place(span)}%` }}>
              {label}
            </span>
          ))}
        </div>
      </div>
    </Widget>
  );
}
