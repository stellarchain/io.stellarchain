"use client";

import { Gift20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import type { ClaimModel } from "./_claims-parts";
import { AnimatedNumber } from "@/motion/animated-number";
import { BarStrip, ShortTitle } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/** Stellar · small. How many open balances the board reads, with rolling digits, over a strip of when they last changed on the ledger. */
export function ClaimSampledWidget({ index, model, title, pending }: { index?: number; model: ClaimModel | null; /** "Sampled balances" for the overview, "Loaded balances" beside the list. */ title: string; /** The note while the read is in flight. */ pending: string }) {
  return (
    <Widget size="small" index={index} label={title}>
      {/* `card` / `card-content` are the hooks the query-lifecycle journey reads the count through; they add no box. */}
      <div data-slot="card" className="contents">
        <WidgetHeader icon={<Gift20Filled />} tint="var(--ios-blue)" title={<ShortTitle text={title} />} subtitle="Open, unclaimed" />
        <div data-slot="card-content" className="contents">
          {/* The count as plain text for assistive technology and for that journey: rolling digits live in a shadow root. */}
          <p className="sr-only">{model ? model.count : ""}</p>
          <div aria-hidden="true" className="mt-2.5 min-w-0">{model ? <AnimatedNumber value={model.count} className={HERO} /> : <Placeholder className="h-7 w-16" />}</div>
        </div>
      </div>
      <p className={META}>{model ? `${number(model.count)} open ledger entries` : pending}</p>
      <BarStrip values={model ? model.timeline.map((bucket) => bucket.open + bucket.locked + bucket.lapsed).slice(-40) : []} tint="var(--ios-blue)" index={index} className="mt-auto" />
    </Widget>
  );
}
