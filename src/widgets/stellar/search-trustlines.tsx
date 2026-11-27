"use client";

import { Link20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { MiniBars } from "./_analytics-parts";

/** Stellar · small. The trustlines behind the searched code, summed over the loaded issuers that report statistics, above a strip of the issuers from most to least held. */
export function SearchTrustlinesWidget({ index, total, counted, values, loading }: { index?: number; /** Null when no loaded issuer reports statistics. */ total: number | null; counted: number; /** Trustlines per issuer, largest first. */ values: number[]; loading: boolean }) {
  return (
    <Widget size="small" index={index} label="Trustlines">
      <WidgetHeader icon={<Link20Filled />} tint="var(--ios-teal)" title="Trustlines" subtitle="Accounts holding the code" />
      <div className="mt-2.5">
        {loading ? <Placeholder className="h-7 w-20" /> : total === null ? <span className={HERO}>—</span> : <AnimatedNumber value={total} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      </div>
      <p className={META}>{loading ? "Reading issuers…" : total === null ? "No loaded issuer reports statistics" : `across ${counted} ${counted === 1 ? "issuer" : "issuers"} with statistics`}</p>
      <MiniBars className="mt-auto" index={index} values={loading ? [] : values} tint="var(--ios-teal)" />
    </Widget>
  );
}
