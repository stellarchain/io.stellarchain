"use client";

import { Cube20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { number, relativeTime, type Ledger } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META, Placeholder } from "./_parts";
import { BarStrip } from "./_records-parts";

/** Stellar · small. The latest closed ledger with rolling digits and how long ago it closed, over the transaction counts of the closes before it; the newest bar is lit. */
export function LedgerLatestWidget({ index, ledgers, now }: { index?: number; ledgers: Ledger[]; now: number }) {
  const latest = ledgers[0];
  const counts = [...ledgers]
    .slice(0, 30)
    .reverse()
    .map((ledger) => ledger.successful_transaction_count + ledger.failed_transaction_count);
  return (
    <Widget size="small" index={index} label="Latest ledger">
      <WidgetHeader icon={<Cube20Filled />} tint="var(--ios-yellow)" title="Latest ledger" subtitle={latest ? `Protocol ${latest.protocol_version}` : "Waiting for the network"} />
      {latest ? (
        <Link
          href={`/ledgers/${latest.sequence}`}
          prefetch={false}
          aria-label={`Open ledger ${number(latest.sequence)}`}
          className="mt-2.5 w-fit rounded-md text-[22px] leading-7 font-semibold tracking-tight text-heading outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue"
        >
          <AnimatedNumber value={latest.sequence} prefix="#" trend={1} />
        </Link>
      ) : (
        <Placeholder className="mt-2.5 h-7 w-28" />
      )}
      <p className={META}>{latest && now > 0 ? `Closed ${relativeTime(latest.closed_at, now)}` : "Waiting for the network"}</p>
      <BarStrip values={counts} tint="var(--ios-blue)" highlight={counts.length ? counts.length - 1 : null} highlightTint="var(--ios-yellow)" index={index} className="mt-auto h-11" />
    </Widget>
  );
}
