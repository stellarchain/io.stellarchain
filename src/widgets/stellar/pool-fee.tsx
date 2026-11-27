"use client";

import { Tag20Filled } from "@fluentui/react-icons";
import { PoolHelp } from "@/components/explorer/pool-directory-ui";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, ScaleTrack } from "./_markets-parts";
import { HERO, META } from "./_parts";

/** Stellar · small. The pool's swap fee as a percentage, over where it sits on a scale from zero to one percent. */
export function PoolFeeWidget({ index, feeBp }: { index?: number; feeBp: number }) {
  const valid = Number.isInteger(feeBp) && feeBp >= 0 && feeBp <= 10000;
  return (
    <Widget size="small" index={index} label="Swap fee">
      <WidgetHeader
        icon={<Tag20Filled />}
        tint="var(--ios-orange)"
        title="Swap fee"
        subtitle="Per swap"
        extra={<span className="hidden sm:inline-flex"><PoolHelp label="About swap fee">The pool fee, reported in basis points. 30 basis points equals 0.30%.</PoolHelp></span>}
      />
      <div className="mt-2.5 min-w-0">{valid ? <Figure value={feeBp / 10000} format={{ style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }} className={HERO} /> : <span className={HERO}>—</span>}</div>
      <p className={META}>{valid ? `${(feeBp / 10).toLocaleString("en-US")} per 1,000 swapped` : "No valid fee reported"}</p>
      <ScaleTrack value={valid ? feeBp : null} max={100} tint="var(--ios-orange)" index={index} labels={["0%", "1%"]} className="mt-auto" />
    </Widget>
  );
}
