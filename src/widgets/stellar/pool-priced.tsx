"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, Ring } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";

/** Stellar · small. How many pools in view have a USD estimate, as a ring of the priced share. Pools without a quote for either reserve stay out of every total. */
export function PoolPricedWidget({ index, priced, total, loading }: { index?: number; priced: number; total: number; loading: boolean }) {
  const share = total > 0 ? priced / total : null;
  return (
    <Widget size="small" index={index} label="Pools with a USD estimate">
      <WidgetHeader icon={<CheckmarkCircle20Filled />} tint="var(--ios-green)" title="Priced pools" subtitle="With a USD estimate" />
      <div className="mt-auto flex min-w-0 items-center gap-3">
        <Ring value={loading ? null : share} tint="var(--ios-green)" index={index} size={64}>
          {share === null || loading ? "—" : `${Math.round(share * 100)}%`}
        </Ring>
        <div className="flex min-w-0 flex-col">
          <div className="flex items-baseline gap-1">
            {loading ? <Placeholder className="h-7 w-10" /> : <Figure value={priced} className={HERO} />}
            <span className={UNIT}>of {total}</span>
          </div>
          <p className={META}>{loading ? "Reading prices…" : total - priced > 0 ? `${total - priced} left out` : "None left out"}</p>
        </div>
      </div>
    </Widget>
  );
}
