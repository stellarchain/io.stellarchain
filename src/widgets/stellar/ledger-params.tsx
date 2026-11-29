"use client";

import { Toolbox20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { number, shorten, stroopsToXlm, type Ledger } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { FactRow } from "./_records-parts";

/** Stellar · medium. The network parameters carried by the latest closed ledger: the protocol version as the figure, then base fee, base reserve and the ledger hash as rows. */
export function LedgerParamsWidget({
  index,
  latest,
  subtitle = "From the latest closed ledger",
  maxTxSet,
}: {
  index?: number;
  latest?: Ledger;
  subtitle?: string;
  /** On a ledger's own page: its transaction-set limit, shown instead of the hash (null when not reported). */
  maxTxSet?: number | null;
}) {
  const reserve = latest?.base_reserve_in_stroops;
  return (
    <Widget size="medium" index={index} label="Network parameters">
      <WidgetHeader icon={<Toolbox20Filled />} tint="var(--ios-indigo)" title={<h2>Network parameters</h2>} subtitle={subtitle} />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-5">
        <div className="flex shrink-0 flex-col">
          <div className="flex items-baseline gap-1">
            {latest ? <AnimatedNumber value={latest.protocol_version} className={HERO} /> : <Placeholder className="h-7 w-10" />}
            <span className={UNIT}>protocol</span>
          </div>
          <p className={META}>Version in force</p>
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-end">
          <FactRow label="Base fee">{latest ? `${number(latest.base_fee_in_stroops)} stroops` : "—"}</FactRow>
          <FactRow label="Base reserve">{reserve !== undefined ? `${stroopsToXlm(String(reserve))} XLM` : "—"}</FactRow>
          {maxTxSet !== undefined ? (
            <FactRow label="Max tx set">{maxTxSet === null ? "Unavailable" : number(maxTxSet)}</FactRow>
          ) : (
            <FactRow label="Ledger hash">
              {latest ? (
                <Link href={`/ledgers/${latest.sequence}`} prefetch={false} title={latest.hash} className="rounded-sm font-mono outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                  {shorten(latest.hash, 6)}
                </Link>
              ) : (
                "—"
              )}
            </FactRow>
          )}
        </dl>
      </div>
    </Widget>
  );
}
