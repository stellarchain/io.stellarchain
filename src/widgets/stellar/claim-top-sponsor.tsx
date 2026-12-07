"use client";

import { PersonMoney20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import type { ClaimModel } from "./_claims-parts";
import { BarStrip, Figure, ShortTitle } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. How concentrated the reserves are: the share of balances the largest sponsor pays for, over a strip of every sponsor ranked by balances. */
export function ClaimTopSponsorWidget({ index, model }: { index?: number; model: ClaimModel | null }) {
  const top = model?.sponsors[0];
  return (
    <FigureTile
      index={index}
      label="Top sponsor share"
      icon={<PersonMoney20Filled />}
      tint="var(--ios-orange)"
      title={<ShortTitle text="Top sponsor share" />}
      subtitle="Sponsors ranked"
      figure={reading(top && model?.count ? top.count / model.count : null, !model, "No sponsored balances loaded")}
      draw={(share) => <Figure value={share} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} />}
      note={model ? `${number(model.sponsors.length)} sponsors · ${number(model.recipients)} recipients` : "Concentration"}
    >
      <BarStrip values={model ? model.sponsors.slice(0, 28).map((sponsor) => sponsor.count) : []} tint="var(--ios-orange)" index={index} accent={0} className="mt-auto" />
    </FigureTile>
  );
}
