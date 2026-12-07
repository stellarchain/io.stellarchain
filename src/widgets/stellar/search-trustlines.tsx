"use client";

import { Link20Filled } from "@fluentui/react-icons";
import { MiniBars } from "./_analytics-parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. The trustlines behind the searched code, summed over the loaded issuers that report statistics, above a strip of the issuers from most to least held. */
export function SearchTrustlinesWidget({ index, total, counted, values, loading }: { index?: number; /** Null when no loaded issuer reports statistics. */ total: number | null; counted: number; /** Trustlines per issuer, largest first. */ values: number[]; loading: boolean }) {
  return (
    <FigureTile
      index={index}
      label="Trustlines"
      icon={<Link20Filled />}
      tint="var(--ios-teal)"
      title="Trustlines"
      subtitle="Accounts holding the code"
      figure={reading(total, loading, "No loaded issuer reports statistics")}
      format={{ notation: "compact", maximumFractionDigits: 2 }}
      note={loading ? "Reading issuers…" : `across ${counted} ${counted === 1 ? "issuer" : "issuers"} with statistics`}
    >
      <MiniBars className="mt-auto" index={index} values={loading ? [] : values} tint="var(--ios-teal)" />
    </FigureTile>
  );
}
