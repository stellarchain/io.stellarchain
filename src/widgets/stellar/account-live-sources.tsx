"use client";

import { PeopleCommunity20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ActiveAccount } from "@/lib/record-filters";
import { number, shorten } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";

const BARS = 24;

/** Stellar · small. How many different accounts sent the transactions in the live window, over one bar per account, busiest first; hover a bar for the account and its count. */
export function AccountLiveSourcesWidget({
  index,
  sources,
  transactions,
  ledgers,
  loading,
}: {
  index?: number;
  /** Source accounts, busiest first. */
  sources: ActiveAccount[];
  /** Transactions and ledgers the live window holds. */
  transactions: number;
  ledgers: number;
  loading: boolean;
}) {
  const bars = sources.slice(0, BARS);
  const max = bars[0]?.transactions ?? 1;
  return (
    <Widget size="small" index={index} label="Accounts sending transactions in the live window">
      <WidgetHeader icon={<PeopleCommunity20Filled />} tint="var(--ios-blue)" title="Active accounts" subtitle="Live window" />
      <div className="mt-2.5 flex items-baseline gap-1">
        {sources.length ? <AnimatedNumber value={sources.length} className={HERO} /> : loading ? <Placeholder className="h-7 w-12" /> : <span className={HERO}>—</span>}
        <span className={UNIT}>{sources.length === 1 ? "account" : "accounts"}</span>
      </div>
      <p className={META}>{sources.length ? `${number(transactions)} transactions · ${number(ledgers)} ledger${ledgers === 1 ? "" : "s"}` : loading ? "Waiting for the stream…" : "Live window unavailable"}</p>
      <div className="mt-auto flex h-10 items-end gap-[3px]">
        {bars.map((source, i) => (
          // Keyed by rank: a slot keeps its bar while the account in it changes.
          <Tooltip key={i} title={`${shorten(source.id, 4)}: ${source.transactions} transaction${source.transactions === 1 ? "" : "s"}`}>
            <motion.span
              className="min-w-0 flex-1 origin-bottom rounded-full bg-ios-blue transition-[height,opacity] duration-mid"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: entranceDelay(index) + i * 0.015, type: "spring", stiffness: 260, damping: 26 }}
              style={{ height: `${14 + (source.transactions / max) * 86}%`, opacity: 0.45 + 0.55 * (source.transactions / max) }}
            />
          </Tooltip>
        ))}
      </div>
    </Widget>
  );
}
