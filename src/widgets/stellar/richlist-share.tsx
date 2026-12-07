"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import { formatRichBalance } from "@/lib/rich-list";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HalfGauge, META } from "./_parts";

/** Stellar · small. The share of total XLM supply held by the top N accounts, on a half gauge that fills with a spring. */
export function RichlistShareWidget({ index, top, share, cumulativeUnits, tint, loading }: { index?: number; top: number; share: number | null; cumulativeUnits?: bigint; tint: string; loading: boolean }) {
  return (
    <Widget size="small" index={index} label={`Share held by the top ${top} accounts`}>
      <WidgetHeader icon={<DataPie20Filled />} tint={tint} title={`Top ${top}`} subtitle="Share of supply" />
      <HalfGauge share={share === null ? null : share / 100} tint={tint} index={index} className="mt-auto">
        {share === null ? "—" : <AnimatedNumber value={share / 100} format={{ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}
      </HalfGauge>
      <p className={`${META} mt-auto text-center`} title={cumulativeUnits !== undefined ? formatRichBalance(cumulativeUnits) + " XLM" : undefined}>
        {cumulativeUnits !== undefined && share !== null
          ? `${(Number(cumulativeUnits) / 1e7).toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 })} XLM held`
          : loading
            ? "Loading the ranking…"
            : "More ranked accounts are needed"}
      </p>
    </Widget>
  );
}
