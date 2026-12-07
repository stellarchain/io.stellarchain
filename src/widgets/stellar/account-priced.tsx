"use client";

import { Tag20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { AccountValuation } from "@/hooks/use-account-valuation";
import { accountValuationNote } from "@/lib/account-balances";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, META, Placeholder } from "./_parts";

const R = 30,
  C = 2 * Math.PI * R;

/** Stellar · small. How many of the account's balances have a USD reference price, as a ring; the rest stay outside the value estimate. */
export function AccountPricedWidget({ index, valuation, count }: { index?: number; valuation: AccountValuation; count: number }) {
  const priced = valuation.model.pricedCount;
  const settled = !valuation.loading || priced > 0;
  const share = count > 0 ? priced / count : 0;
  // "Without a price" is a statement about the asset; a read that did not complete is not one.
  const tone = accountValuationNote({ pricedCount: priced, count, error: valuation.error, stale: valuation.stale }).tone;
  const caption = !settled ? "Pricing balances…"
    : tone === "failed" ? "Prices not loaded"
      : tone === "partial" ? `${count - priced} unpriced · read incomplete`
        : count - priced > 0 ? `${count - priced} without a price` : count ? "every balance priced" : "No balances";
  return (
    <Widget size="small" index={index} label="Priced balances">
      <WidgetHeader icon={<Tag20Filled />} tint="var(--ios-green)" title="Priced" subtitle="USD reference" />
      <div className="relative mx-auto mt-auto grid size-[84px] place-items-center">
        <svg viewBox="0 0 72 72" className="absolute inset-0 size-full -rotate-90" aria-hidden>
          <circle cx="36" cy="36" r={R} fill="none" strokeWidth="6" className="stroke-fill-secondary" />
          <motion.circle
            cx="36"
            cy="36"
            r={R}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            stroke="var(--ios-green)"
            strokeDasharray={C}
            initial={{ strokeDashoffset: C }}
            animate={{ strokeDashoffset: C * (1 - (settled ? share : 0)) }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 90, damping: 20 }}
          />
        </svg>
        <span className="relative text-[20px] leading-none font-semibold tracking-tight text-heading tabular">
          {settled ? (
            <>
              {tone === "failed" ? "—" : <AnimatedNumber value={priced} />}
              <span className="text-[13px] font-medium text-tertiary">/{count}</span>
            </>
          ) : (
            <Placeholder className="h-5 w-10" />
          )}
        </span>
      </div>
      <p className={`${META} mt-auto text-center`}>{caption}</p>
    </Widget>
  );
}
