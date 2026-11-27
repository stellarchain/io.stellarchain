"use client";

import { DataPie20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { CLAIM_STATUS, CLAIM_STATUSES, claimPct, type ClaimModel } from "./_claims-parts";
import { Figure, SplitBar } from "./_markets-parts";
import { Placeholder } from "./_parts";

/** Stellar · medium. The balances in view by what a recipient can do today: claimable now, time-locked or lapsed, as three counts over a split bar. */
export function ClaimStatusWidget({ index, model, className }: { index?: number; model: ClaimModel | null; className?: string }) {
  return (
    <Widget size="medium" index={index} label="Balances by claim status" className={className}>
      <WidgetHeader icon={<DataPie20Filled />} tint="var(--ios-indigo)" title="Claim status" subtitle="What a recipient can do today" />
      {!model ? (
        <Placeholder className="mt-auto h-16 w-full rounded-xl" />
      ) : (
        <>
          <dl className="mt-auto grid grid-cols-3 gap-2">
            {CLAIM_STATUSES.map((key) => (
              <div key={key} className="flex min-w-0 flex-col gap-1" title={`${CLAIM_STATUS[key].note} · ${claimPct(model.status[key], model.count).toFixed(0)}% of ${number(model.count)}`}>
                <dt className="flex items-center gap-1.5 text-[11px] leading-[18px] text-tertiary">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: CLAIM_STATUS[key].color }} />
                  <span className="truncate">{CLAIM_STATUS[key].label}</span>
                </dt>
                <dd className="text-[22px] leading-none font-semibold tracking-tight text-heading">
                  <Figure value={model.status[key]} />
                </dd>
              </div>
            ))}
          </dl>
          <SplitBar index={index} className="mt-3 h-2.5" parts={CLAIM_STATUSES.map((key) => ({ key, label: CLAIM_STATUS[key].label, value: model.status[key], color: CLAIM_STATUS[key].color }))} />
        </>
      )}
    </Widget>
  );
}
