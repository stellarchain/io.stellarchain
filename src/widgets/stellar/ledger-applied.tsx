"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, OpenLink, UNIT } from "./_parts";
import { Track } from "./_records-parts";

/** Stellar · small. Operations the ledger applied, against every operation in its transaction set as a track: the gap is operations of transactions that failed. */
export function LedgerAppliedWidget({ index, applied, inSet, href }: { index?: number; applied: number; /** Operations in the transaction set, including failed transactions; null when not reported. */ inSet: number | null; href?: string }) {
  const share = inSet ? applied / inSet : null;
  return (
    <Widget size="small" index={index} label="Operations applied">
      <WidgetHeader icon={<Flash20Filled />} tint="var(--ios-indigo)" title="Operations" subtitle="Applied by this ledger" extra={href ? <OpenLink href={href} label="Open this ledger's operations" /> : undefined} />
      <div className="mt-2.5 flex items-baseline gap-1">
        <AnimatedNumber value={applied} className={HERO} />
        <span className={UNIT}>ops</span>
      </div>
      <p className={META}>{inSet === null ? "Transaction-set count not reported" : `of ${number(inSet)} in the transaction set`}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track value={share} tint="var(--ios-indigo)" index={index} />
        <div className="flex justify-between text-[11px] leading-none text-tertiary tabular">
          <span>applied</span>
          <span>{share === null ? "—" : `${(Math.min(1, share) * 100).toFixed(1)}%`}</span>
        </div>
      </div>
    </Widget>
  );
}
