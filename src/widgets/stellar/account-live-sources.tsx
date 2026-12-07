"use client";

import { PeopleCommunity20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ActiveAccount } from "@/lib/record-filters";
import { number, shorten } from "@/lib/stellar-model";
import { Tooltip } from "@/widgets/stellar/_controls";
import { entranceDelay } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

const BARS = 24;

/** Stellar · small. How many different accounts sent the transactions in the live window, over one bar per account, busiest first; hover a bar for the account and its count. */
export function AccountLiveSourcesWidget({
  index,
  sources,
  transactions,
  ledgers,
  loading,
  idle,
}: {
  index?: number;
  /** Source accounts, busiest first. */
  sources: ActiveAccount[];
  /** Transactions and ledgers the live window holds. */
  transactions: number;
  ledgers: number;
  loading: boolean;
  /** Why there is nothing to show. */
  idle: string;
}) {
  const bars = sources.slice(0, BARS);
  const max = bars[0]?.transactions ?? 1;
  return (
    <FigureTile
      index={index}
      label="Accounts sending transactions in the live window"
      icon={<PeopleCommunity20Filled />}
      tint="var(--ios-blue)"
      title="Active accounts"
      subtitle="Live window"
      figure={reading(sources.length || null, loading && !sources.length, idle)}
      unit={sources.length === 1 ? "account" : "accounts"}
      note={sources.length ? `${number(transactions)} transactions · ${number(ledgers)} ledger${ledgers === 1 ? "" : "s"}` : idle}
    >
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
    </FigureTile>
  );
}
