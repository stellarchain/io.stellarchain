"use client";

import { ArrowRepeatAll20Filled } from "@fluentui/react-icons";
import type { ActiveAccount } from "@/lib/record-filters";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HalfGauge } from "./_accounts-parts";
import { META, Placeholder } from "./_parts";

/** Stellar · small. The share of the live window's source accounts that sent more than one transaction, as a half gauge. */
export function AccountLiveRepeatWidget({ index, sources, loading, className }: { index?: number; sources: ActiveAccount[]; loading: boolean; className?: string }) {
  const repeat = sources.filter((source) => source.transactions > 1).length;
  const share = sources.length ? (repeat / sources.length) * 100 : null;
  return (
    <Widget size="small" index={index} label="Accounts that sent more than one transaction" className={className}>
      <WidgetHeader icon={<ArrowRepeatAll20Filled />} tint="var(--ios-purple)" title="Repeat senders" subtitle="More than one transaction" />
      <HalfGauge value={share} tint="var(--ios-purple)" index={index} className="mx-auto mt-auto">
        <span className="text-[22px] leading-none font-semibold tracking-tight text-heading">
          {share === null ? loading ? <Placeholder className="mx-auto h-5 w-12" /> : "—" : <AnimatedNumber value={share / 100} format={{ style: "percent", maximumFractionDigits: 0 }} />}
        </span>
      </HalfGauge>
      <p className={`${META} mt-auto text-center`}>{sources.length ? `${repeat} of ${sources.length} accounts` : loading ? "Waiting for the stream…" : "Live window unavailable"}</p>
    </Widget>
  );
}
