"use client";

import { People20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { COMPACT, Track } from "./_accounts-parts";
import { HERO, META, Placeholder } from "./_parts";

/** Stellar · small. Funded accounts on the network, with how many of them the balance ranking tracks as a track that fills with a spring. */
export function RichlistFundedWidget({ index, funded, tracked, loading }: { index?: number; funded: number | null | undefined; tracked: number | undefined; loading: boolean }) {
  const coverage = funded && tracked !== undefined ? Math.min(100, (tracked / funded) * 100) : null;
  return (
    <Widget size="small" index={index} label="Funded accounts">
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Funded accounts" subtitle="On the network" />
      <div className="mt-2.5" title={funded != null ? number(funded) + " funded accounts" : undefined}>
        {funded != null ? <AnimatedNumber value={funded} format={COMPACT} className={HERO} /> : loading ? <Placeholder className="h-7 w-20" /> : <span className={HERO}>—</span>}
      </div>
      <p className={META}>{funded != null ? "hold XLM today" : loading ? "Loading the ranking…" : "Count unavailable"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track value={coverage} tint="var(--ios-teal)" index={index} />
        <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">{tracked !== undefined ? `${number(tracked)} ranked` : "Ranking coverage"}</span>
          <span>{coverage === null ? "—" : `${coverage.toFixed(coverage >= 99.95 ? 0 : 1)}%`}</span>
        </div>
      </div>
    </Widget>
  );
}
