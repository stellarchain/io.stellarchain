"use client";

import { Share20Filled } from "@fluentui/react-icons";
import { PoolHelp } from "@/components/explorer/pool-directory-ui";
import { exactAssetAmount } from "@/lib/asset-detail-model";
import { formatPrice } from "@/lib/explorer-discovery";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, Magnitude } from "./_markets-parts";
import { HERO, META } from "./_parts";

/**
 * Stellar · small. The LP share supply the pool reports, with rolling digits
 * and what one share is worth at the estimate, over pips of its order of
 * magnitude. The exact supply is the figure's tooltip.
 */
export function PoolSharesWidget({ index, shares, liquidity }: { index?: number; shares: string; liquidity: number | null }) {
  const supply = /^\d+(\.\d{1,7})?$/.test(shares) && Number.isFinite(Number(shares)) ? Number(shares) : null;
  const price = supply !== null && supply > 0 && liquidity !== null ? liquidity / supply : null;
  return (
    <Widget size="small" index={index} label="LP shares">
      <WidgetHeader
        icon={<Share20Filled />}
        tint="var(--ios-teal)"
        title="LP shares"
        subtitle="Reported supply"
        extra={<span className="hidden sm:inline-flex"><PoolHelp label="About lp shares">Total LP shares reported by the pool. The exact amount is in Pool details.</PoolHelp></span>}
      />
      <div className="mt-2.5 min-w-0" title={supply === null ? "Not reported" : `${exactAssetAmount(shares)} LP shares`}>
        {supply === null ? <span className={HERO}>—</span> : <Figure value={supply} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      </div>
      <p className={META}>{price === null ? "Share value unavailable" : `1 share ≈ $${formatPrice(price)}`}</p>
      <Magnitude value={supply} tint="var(--ios-teal)" index={index} steps={10} className="mt-auto" />
    </Widget>
  );
}
