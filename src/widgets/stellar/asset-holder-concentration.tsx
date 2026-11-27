"use client";

import { Crown20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, Placeholder, UNIT } from "./_parts";

export interface ConcentrationTier {
  /** How many of the largest loaded balances the tier adds up. */
  top: number;
  /** Their share of the combined loaded balance, 0 to 100. */
  share: number;
}

/** Stellar · medium. How concentrated the loaded balances are: the share held by the largest ten, with a track for each tier (the largest one, five, ten and so on). Shares compare loaded balances, never total supply. */
export function AssetHolderConcentrationWidget({ index, tiers, loaded, loading }: { index?: number; tiers: ConcentrationTier[]; /** Addresses loaded so far. */ loaded: number; loading: boolean }) {
  const lead = tiers.find((tier) => tier.top === 10) ?? tiers.at(-1) ?? null;
  const delay = entranceDelay(index);
  return (
    <Widget size="medium" index={index} label="Concentration of loaded balances">
      <div className="@container flex min-h-0 flex-1 flex-col">
        <WidgetHeader icon={<Crown20Filled />} tint="var(--ios-purple)" title={<h2>Concentration</h2>} subtitle={`Largest of ${loaded.toLocaleString("en-US")} loaded addresses · not total supply`} />
        {/* The figure beside its tiers at every width: stacked, four tiers do not fit a 196px cell. */}
        <div className="flex min-h-0 flex-1 gap-x-4 @min-[340px]:gap-x-6">
          <div className="mt-2.5 w-[36%] min-w-0 shrink-0 @min-[340px]:w-[42%]">
            <div className="flex min-w-0 items-baseline gap-1.5">
              {loading ? <Placeholder className="h-7 w-20" /> : lead ? <AnimatedNumber value={lead.share / 100} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} className={HERO} /> : <span className={HERO}>—</span>}
            </div>
            <p className={`${UNIT} mt-1 leading-[16px]`}>{lead ? `held by the largest ${lead.top === 1 ? "address" : lead.top}` : loading ? "Loading…" : "Needs known balances"}</p>
          </div>
          <ul className="mt-auto flex min-w-0 flex-1 flex-col gap-1.5" aria-label="Share of loaded balances by tier">
            {(loading ? [] : tiers).map((tier, i) => (
              <li key={tier.top} className="flex items-center gap-2 text-[11px] leading-4">
                <span className="w-11 shrink-0 text-secondary tabular">Top {tier.top}</span>
                <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-tertiary" aria-hidden>
                  <motion.span className="block h-full rounded-full bg-ios-purple" style={{ minWidth: 2 }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, tier.share)}%` }} transition={{ delay: delay + i * 0.04, duration: 0.5, ease: "easeOut" }} />
                </span>
                <span className="w-12 shrink-0 text-right font-medium text-heading tabular">{tier.share.toFixed(1)}%</span>
              </li>
            ))}
            {loading && <Placeholder className="h-14 w-full rounded-lg" />}
          </ul>
        </div>
      </div>
    </Widget>
  );
}
