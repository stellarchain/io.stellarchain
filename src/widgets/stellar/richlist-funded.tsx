"use client";

import { People20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { COMPACT } from "./_accounts-parts";
import { fraction, HERO, Track } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. Funded accounts on the network, with how many of them the balance ranking tracks as a track that fills with a spring. */
export function RichlistFundedWidget({ index, funded, tracked, loading }: { index?: number; funded: number | null | undefined; tracked: number | undefined; loading: boolean }) {
  const coverage = funded && tracked !== undefined ? Math.min(100, (tracked / funded) * 100) : null;
  return (
    <FigureTile
      index={index}
      label="Funded accounts"
      icon={<People20Filled />}
      tint="var(--ios-teal)"
      title="Funded accounts"
      subtitle="On the network"
      figure={reading(funded, loading && funded == null, "Count unavailable")}
      draw={(count) => (
        <span title={number(count) + " funded accounts"} className="leading-none">
          <AnimatedNumber value={count} format={COMPACT} className={HERO} />
        </span>
      )}
      note={funded != null ? "hold XLM today" : "Loading the ranking…"}
    >
      <div className="mt-auto flex flex-col gap-1.5">
        <Track share={fraction(coverage)} tint="var(--ios-teal)" index={index} />
        <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">{tracked !== undefined ? `${number(tracked)} ranked` : "Ranking coverage"}</span>
          <span>{coverage === null ? "—" : `${coverage.toFixed(coverage >= 99.95 ? 0 : 1)}%`}</span>
        </div>
      </div>
    </FigureTile>
  );
}
