"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { Address } from "@/components/explorer/address";
import { counted, isPoolShareAsset } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, Placeholder, UNIT } from "./_parts";

export interface TxBalanceRow {
  account: string;
  asset: string;
  /** A signed exact decimal string. */
  delta: string;
}

const assetCode = (asset: string) => (isPoolShareAsset(asset) ? "pool shares" : asset === "native" ? "XLM" : asset.split(":")[0]);

/** Stellar · medium. The transaction's net balance changes: how many there are, split into credits and debits, beside the first rows with their signed amounts as pills. */
export function TxBalancesWidget({
  index,
  state,
  balances,
  loaded,
  href = "#balances",
}: {
  index?: number;
  /** `failed`: the operations did not commit. `unavailable`: neither metadata nor effects could give the changes. */
  state: "loading" | "failed" | "unavailable" | "ready";
  balances: TxBalanceRow[];
  /** Effects read so far, when the changes wait on the rest of them. */
  loaded?: number | null;
  href?: string;
}) {
  const credits = balances.filter((row) => !row.delta.startsWith("-")).length;
  const shown = balances.slice(0, 3);
  const delay = entranceDelay(index);
  return (
    <Widget size="medium" index={index} label="Balance changes">
      <WidgetHeader
        icon={<ArrowSwap20Filled />}
        tint="var(--ios-green)"
        title="Balance changes"
        subtitle="Net, per account and asset"
        extra={
          balances.length > shown.length ? (
            <a href={href} className="inline-flex h-6 shrink-0 items-center rounded-full bg-fill-tertiary px-2.5 text-[11px] font-semibold text-secondary outline-none hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue">
              All {balances.length}
            </a>
          ) : undefined
        }
      />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="shrink-0">
          <div className="flex items-baseline gap-1">
            {state === "loading" ? <Placeholder className="h-7 w-8" /> : state === "ready" ? <AnimatedNumber value={balances.length} className={HERO} /> : <span className={cn(HERO, "tabular")}>{state === "failed" ? "0" : "–"}</span>}
            <span className={UNIT}>{balances.length === 1 ? "change" : "changes"}</span>
          </div>
          <p className={cn(META, "max-w-28 whitespace-normal")}>
            {state === "failed" ? "Did not commit" : state === "unavailable" ? "Incomplete" : state === "loading" ? "Reading effects" : balances.length ? `${credits} in · ${balances.length - credits} out` : "None recorded"}
          </p>
        </div>
        {(state === "unavailable" || state === "failed" || (state === "ready" && !balances.length)) && (
          <div className="flex min-w-0 flex-1 flex-col items-start justify-end gap-2 border-l-[0.5px] border-split pl-4">
            <p className="text-[12px] leading-[17px] text-pretty text-secondary">
              {state === "failed"
                ? "Nothing moved: the operations were rolled back. The fee was still charged."
                : state === "ready"
                  ? "No account or trustline balance changed."
                  : loaded != null
                    ? `${counted(loaded, "effect")} loaded. The net change needs all of them.`
                    : "Neither the metadata nor the effects returned the changes."}
            </p>
            {state === "unavailable" && loaded != null && (
              <a href={href} className="inline-flex h-6 items-center rounded-full bg-fill-tertiary px-2.5 text-[11px] font-semibold text-heading outline-none hover:bg-fill-secondary focus-visible:ring-2 focus-visible:ring-ios-blue">
                Load remaining effects
              </a>
            )}
          </div>
        )}
        <ul className={cn("min-w-0 flex-1 flex-col justify-end", state === "loading" || balances.length ? "flex" : "hidden")}>
          {state === "loading"
            ? [0, 1, 2].map((i) => (
                <li key={i} className="flex h-[26px] items-center border-t-[0.5px] border-split first:border-t-0">
                  <Placeholder className="h-3 w-full" />
                </li>
              ))
            : shown.map((row, i) => {
                const out = row.delta.startsWith("-");
                return (
                  <motion.li
                    key={row.account + row.asset}
                    className="flex h-[26px] min-w-0 items-center justify-between gap-2 border-t-[0.5px] border-split first:border-t-0"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: delay + i * 0.07, type: "spring", stiffness: 300, damping: 34 }}
                  >
                    <Address id={row.account} className="min-w-0 shrink text-[12px]" />
                    <span
                      title={`${out ? "" : "+"}${row.delta} ${row.asset}`}
                      className={cn("inline-flex h-5 max-w-[60%] shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold tabular", out ? "bg-fill-tertiary text-heading" : "bg-ios-green/15 text-ios-green-deep")}
                    >
                      <span className="truncate">
                        {out ? "−" + row.delta.slice(1) : "+" + row.delta}
                      </span>
                      <span className="shrink-0 font-medium opacity-80">{assetCode(row.asset)}</span>
                    </span>
                  </motion.li>
                );
              })}
        </ul>
      </div>
    </Widget>
  );
}
