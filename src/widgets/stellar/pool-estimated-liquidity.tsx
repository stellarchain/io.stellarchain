"use client";

import { Drop20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { poolLiquidity } from "@/components/explorer/pool-directory-ui";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { assetCode } from "@/lib/explorer-discovery";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure } from "./_markets-parts";
import { entranceDelay, HERO, META, Placeholder } from "./_parts";

const TINTS = ["var(--ios-blue)", "var(--ios-teal)"];

/**
 * Stellar · small. The pool's estimated USD liquidity with rolling digits, over
 * one bar per reserve of its reference value. Unavailable when either nonzero
 * reserve has no quote.
 */
export function PoolEstimatedLiquidityWidget({ index, liquidity, reserves, values, loading }: { index?: number; liquidity: number | null; reserves: { asset: string }[]; values: (number | null)[]; loading: boolean }) {
  const top = Math.max(...values.map((value) => value ?? 0), 0);
  return (
    <Widget size="small" index={index} label="Estimated liquidity in USD">
      <WidgetHeader
        icon={<Drop20Filled />}
        tint="var(--ios-blue)"
        title="Liquidity"
        subtitle="USD estimate"
        extra={
          <span className="hidden sm:inline-flex">
            <InfoTooltip label="About estimated liquidity">
              Estimated USD value of both reported reserves using dated DEX rates into XLM and Orion CEX XLM/USD. Unavailable if either nonzero reserve has no quote.
            </InfoTooltip>
          </span>
        }
      />
      <div className="mt-2.5 min-w-0">
        {loading ? (
          <Placeholder className="h-7 w-24" />
        ) : liquidity === null ? (
          <span className={HERO}>—</span>
        ) : (
          <Figure value={liquidity} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }} className={HERO} />
        )}
      </div>
      <p className={META}>{loading ? "Reading reference prices…" : liquidity === null ? "A reserve has no quote" : "Both reserves valued"}</p>
      <ul className="mt-auto flex flex-col gap-1.5" aria-label="Reference value of each reserve">
        {reserves.map((reserve, i) => (
          <li key={reserve.asset} className="flex items-center gap-2 text-[10px] leading-none text-tertiary tabular">
            <span className="w-10 shrink-0 truncate">{assetCode(reserve.asset)}</span>
            <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary">
              {values[i] !== null && top > 0 && (
                <motion.span
                  className="block h-full origin-left rounded-full"
                  style={{ width: `${Math.max(2, ((values[i] ?? 0) / top) * 100)}%`, background: TINTS[i] }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 160, damping: 24 }}
                />
              )}
            </span>
            <span className="w-11 shrink-0 text-right text-secondary">{loading ? "…" : values[i] == null ? "—" : `$${poolLiquidity(values[i])}`}</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}
