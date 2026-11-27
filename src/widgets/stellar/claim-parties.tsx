"use client";

import { People20Filled } from "@fluentui/react-icons";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import type { ClaimantReading } from "@/lib/claim-detail";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/** Stellar · small. How many accounts are named on a claimable balance, split into those that can claim and those that never can, over their identicons. */
export function ClaimPartiesWidget({ index, readings }: { index?: number; readings: ClaimantReading[] | null }) {
  const able = readings?.filter((reading) => reading.role !== "marker").length ?? 0,
    markers = (readings?.length ?? 0) - able;
  return (
    <Widget size="small" index={index} label="Claimants">
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Claimants" subtitle="On the balance" />
      <div className="mt-2.5 min-w-0">{readings ? <Figure value={readings.length} className={HERO} /> : <Placeholder className="h-7 w-10" />}</div>
      <p className={META}>{readings ? `${able} can claim${markers ? ` · ${markers} never` : ""}` : "Reading the claimants"}</p>
      <div aria-hidden="true" className="mt-auto flex [&>*+*]:-ml-1.5 [&>*]:ring-2 [&>*]:ring-widget-surface">
        {readings?.slice(0, 6).map((reading, order) => (
          <span key={reading.destination + order} className="rounded-full">
            <AccountIdenticon id={reading.destination} size="sm" />
          </span>
        ))}
      </div>
    </Widget>
  );
}
