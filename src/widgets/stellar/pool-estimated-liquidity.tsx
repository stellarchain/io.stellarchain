"use client";

import { Drop20Filled } from "@fluentui/react-icons";
import { poolLiquidity } from "@/components/explorer/pool-directory-ui";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { assetCode } from "@/lib/explorer-discovery";
import { Figure } from "./_markets-parts";
import { HERO, Track } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

const TINTS = ["var(--ios-blue)", "var(--ios-teal)"];

/**
 * Stellar · small. The pool's estimated USD liquidity with rolling digits, over
 * one bar per reserve of its reference value. Unavailable when either nonzero
 * reserve has no quote.
 */
export function PoolEstimatedLiquidityWidget({ index, liquidity, reserves, values, loading }: { index?: number; liquidity: number | null; reserves: { asset: string }[]; values: (number | null)[]; loading: boolean }) {
  const top = Math.max(...values.map((value) => value ?? 0), 0);
  return (
    <FigureTile
      index={index}
      label="Estimated liquidity in USD"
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
      figure={reading(liquidity, loading, "A reserve has no quote")}
      draw={(usd) => <Figure value={usd} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      note={loading ? "Reading reference prices…" : "Both reserves valued"}
    >
      <ul className="mt-auto flex flex-col gap-1.5" aria-label="Reference value of each reserve">
        {reserves.map((reserve, i) => (
          <li key={reserve.asset} className="flex items-center gap-2 text-[10px] leading-none text-tertiary tabular">
            <span className="w-10 shrink-0 truncate">{assetCode(reserve.asset)}</span>
            <Track share={values[i] !== null && top > 0 ? Math.max(0.02, (values[i] ?? 0) / top) : null} tint={TINTS[i]} index={index} order={i} className="h-1.5 min-w-0 flex-1" />
            <span className="w-11 shrink-0 text-right text-secondary">{loading ? "…" : values[i] == null ? "—" : `$${poolLiquidity(values[i])}`}</span>
          </li>
        ))}
      </ul>
    </FigureTile>
  );
}
