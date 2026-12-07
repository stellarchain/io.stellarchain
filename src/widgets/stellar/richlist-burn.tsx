"use client";

import { Fire20Filled } from "@fluentui/react-icons";
import { formatRichBalance } from "@/lib/rich-list";
import { AnimatedNumber } from "@/motion/animated-number";
import { COMPACT } from "./_accounts-parts";
import { fraction, HERO, OpenLink, Track } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. XLM held by the known burn account, and its share of every lumen on the ledger as a track. */
export function RichlistBurnWidget({ index, burnUnits, supplyUnits, href, loading }: { index?: number; burnUnits: bigint | null | undefined; supplyUnits: bigint | null | undefined; href?: string; loading: boolean }) {
  // Supply excludes the burn account, so the ledger total is the two together.
  const share = burnUnits != null && supplyUnits != null ? Number((burnUnits * BigInt(100000)) / (burnUnits + supplyUnits)) / 1000 : null;
  return (
    <FigureTile
      index={index}
      label="Burned XLM"
      icon={<Fire20Filled />}
      tint="var(--ios-red)"
      title="Burned"
      subtitle="Out of supply"
      extra={href && <OpenLink href={href} label="Open the burn account" />}
      figure={reading(burnUnits != null ? Number(burnUnits) / 1e7 : null, loading && burnUnits == null, "Burn balance unavailable")}
      draw={(xlm) => (
        <span title={burnUnits != null ? formatRichBalance(burnUnits) + " XLM" : undefined} className="leading-none">
          <AnimatedNumber value={xlm} format={COMPACT} className={HERO} />
        </span>
      )}
      unit="XLM"
      note={burnUnits != null ? "in the known burn account" : "Loading the ranking…"}
    >
      <div className="mt-auto flex flex-col gap-1.5">
        <Track share={fraction(share)} tint="var(--ios-red)" index={index} />
        <div className="flex justify-between text-[10px] leading-none text-tertiary tabular">
          <span>of all lumens</span>
          <span>{share === null ? "—" : `${share.toFixed(1)}%`}</span>
        </div>
      </div>
    </FigureTile>
  );
}
