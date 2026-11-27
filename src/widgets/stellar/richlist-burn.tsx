"use client";

import { Fire20Filled } from "@fluentui/react-icons";
import { formatRichBalance } from "@/lib/rich-list";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { COMPACT, Track } from "./_accounts-parts";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

/** Stellar · small. XLM held by the known burn account, and its share of every lumen on the ledger as a track. */
export function RichlistBurnWidget({ index, burnUnits, supplyUnits, href, loading }: { index?: number; burnUnits: bigint | null | undefined; supplyUnits: bigint | null | undefined; href?: string; loading: boolean }) {
  // Supply excludes the burn account, so the ledger total is the two together.
  const share = burnUnits != null && supplyUnits != null ? Number((burnUnits * BigInt(100000)) / (burnUnits + supplyUnits)) / 1000 : null;
  return (
    <Widget size="small" index={index} label="Burned XLM">
      <WidgetHeader icon={<Fire20Filled />} tint="var(--ios-red)" title="Burned" subtitle="Out of supply" extra={href && <OpenLink href={href} label="Open the burn account" />} />
      <div className="mt-2.5 flex items-baseline gap-1" title={burnUnits != null ? formatRichBalance(burnUnits) + " XLM" : undefined}>
        {burnUnits != null ? <AnimatedNumber value={Number(burnUnits) / 1e7} format={COMPACT} className={HERO} /> : loading ? <Placeholder className="h-7 w-20" /> : <span className={HERO}>—</span>}
        <span className={UNIT}>XLM</span>
      </div>
      <p className={META}>{burnUnits != null ? "in the known burn account" : loading ? "Loading the ranking…" : "Burn balance unavailable"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track value={share} tint="var(--ios-red)" index={index} />
        <div className="flex justify-between text-[10px] leading-none text-tertiary tabular">
          <span>of all lumens</span>
          <span>{share === null ? "—" : `${share.toFixed(1)}%`}</span>
        </div>
      </div>
    </Widget>
  );
}
