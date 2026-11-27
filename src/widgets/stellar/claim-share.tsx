"use client";

import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, Ring, ShortTitle } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/** Stellar · small. One share of the balances in view as a ring beside its percentage: claimable now, or reclaimable by the sponsor. */
export function ClaimShareWidget({
  index,
  icon,
  tint,
  title,
  subtitle,
  part,
  whole,
  note,
  ready,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  title: string;
  subtitle: string;
  part: number;
  whole: number;
  note: string;
  /** False while the balances are still being read. */
  ready: boolean;
}) {
  const share = ready && whole > 0 ? part / whole : null;
  return (
    <Widget size="small" index={index} label={title}>
      <WidgetHeader icon={icon} tint={tint} title={<ShortTitle text={title} />} subtitle={subtitle} />
      <div className="mt-auto flex min-w-0 items-center gap-3">
        <Ring value={share} tint={tint} index={index} size={52} stroke={6} />
        {!ready ? <Placeholder className="h-7 w-14" /> : share === null ? <span className={HERO}>—</span> : <Figure value={share} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} />}
      </div>
      <p className={`${META} mt-2`} title={note}>
        {note}
      </p>
    </Widget>
  );
}
