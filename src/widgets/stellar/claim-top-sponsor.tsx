"use client";

import { PersonMoney20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import type { ClaimModel } from "./_claims-parts";
import { BarStrip, Figure, ShortTitle } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/** Stellar · small. How concentrated the reserves are: the share of balances the largest sponsor pays for, over a strip of every sponsor ranked by balances. */
export function ClaimTopSponsorWidget({ index, model }: { index?: number; model: ClaimModel | null }) {
  const top = model?.sponsors[0];
  return (
    <Widget size="small" index={index} label="Top sponsor share">
      <WidgetHeader icon={<PersonMoney20Filled />} tint="var(--ios-orange)" title={<ShortTitle text="Top sponsor share" />} subtitle="Sponsors ranked" />
      <div className="mt-2.5 min-w-0">
        {!model ? <Placeholder className="h-7 w-14" /> : top && model.count ? <Figure value={top.count / model.count} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} /> : <span className={HERO}>—</span>}
      </div>
      <p className={META}>{model ? `${number(model.sponsors.length)} sponsors · ${number(model.recipients)} recipients` : "Concentration"}</p>
      <BarStrip values={model ? model.sponsors.slice(0, 28).map((sponsor) => sponsor.count) : []} tint="var(--ios-orange)" index={index} accent={0} className="mt-auto" />
    </Widget>
  );
}
