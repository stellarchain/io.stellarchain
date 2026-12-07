"use client";

import { Link20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ACCOUNT_HERO_ROW } from "./_accounts-parts";
import { HERO, META, OpenLink, Track, UNIT } from "./_parts";

/** The protocol's cap on entries one account may own. */
const SUBENTRY_LIMIT = 1000;

/** A count as printed; a count the response did not carry is a dash, never a zero. */
const reported = (count?: number | null) => (count == null ? "—" : number(count));

/** Stellar · small. How many issued assets the account trusts, and how much of the protocol's subentry allowance its entries use, as a track. */
export function AccountHoldingsWidget({ index, trustlines, subentries, sponsoring, sponsored, href }: { index?: number; trustlines: number; subentries: number; sponsoring?: number | null; sponsored?: number | null; href?: string }) {
  const used = Math.min(100, (subentries / SUBENTRY_LIMIT) * 100);
  return (
    <Widget size="small" index={index} label="Trustlines">
      <WidgetHeader icon={<Link20Filled />} tint="var(--ios-teal)" title="Trustlines" subtitle="Issued assets held" extra={href && <OpenLink href={href} label="Open balances" />} />
      <div className={ACCOUNT_HERO_ROW}>
        <AnimatedNumber value={trustlines} className={HERO} />
        <span className={UNIT}>{trustlines === 1 ? "asset" : "assets"}</span>
      </div>
      <p className={META}>{sponsoring || sponsored ? `Sponsoring ${reported(sponsoring)} · sponsored ${reported(sponsored)}` : `${number(subentries)} subentr${subentries === 1 ? "y" : "ies"}`}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track share={used / 100} tint={used >= 90 ? "var(--ios-red)" : used >= 60 ? "var(--ios-orange)" : "var(--ios-teal)"} index={index} />
        <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">{number(subentries)} of {number(SUBENTRY_LIMIT)} entries</span>
          <span>{used.toFixed(used > 0 && used < 10 ? 1 : 0)}%</span>
        </div>
      </div>
    </Widget>
  );
}
