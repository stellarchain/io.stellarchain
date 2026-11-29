"use client";

import { Cube20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { number, relativeTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META } from "./_parts";

/** Stellar · small. The ledger in which a claimable balance last changed, as a link, with how long ago that was. */
export function ClaimModifiedWidget({ index, ledger, time, now }: { index?: number; ledger: number; time?: string | null; now: number }) {
  const at = time ? new Date(time) : null;
  return (
    <Widget size="small" index={index} label="Last change">
      <WidgetHeader icon={<Cube20Filled />} tint="var(--ios-yellow)" title="Last change" subtitle="Ledger" />
      <div className="mt-2.5 min-w-0">
        <Link
          href={`/ledgers/${ledger}`}
          prefetch={false}
          className={`${HERO} inline-flex min-h-7 items-center rounded-sm text-[22px] tabular outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue`}
        >
          #{number(ledger)}
        </Link>
      </div>
      <p className={META}>{time ? (now > 0 ? relativeTime(time, now) : "…") : "Time unavailable"}</p>
      {time && at && <p className="mt-auto truncate text-[11px] leading-[18px] text-tertiary tabular">
        <time dateTime={time}>{at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</time>
      </p>}
    </Widget>
  );
}
