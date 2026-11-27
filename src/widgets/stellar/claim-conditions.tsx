"use client";

import { LockClosed20Filled } from "@fluentui/react-icons";
import type { ConditionKind } from "@/lib/claimable-insights";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { CLAIM_CONDITIONS, CLAIM_STATUS, CLAIM_STATUSES, claimPct, type ClaimModel } from "./_claims-parts";
import { ShareRow, SplitBar } from "./_markets-parts";
import { Placeholder } from "./_parts";

const share = (part: number, whole: number) => {
  const value = claimPct(part, whole);
  return value > 0 && value < 1 ? "<1%" : `${value.toFixed(0)}%`;
};

/**
 * Stellar · large. What recipients must satisfy: the balances in view split by
 * claim status as a bar over its three counts, then the predicate kinds ranked
 * by share, and how many claimants a balance names.
 */
export function ClaimConditionsWidget({ index, model }: { index?: number; model: ClaimModel | null }) {
  const kinds = model
    ? (Object.keys(CLAIM_CONDITIONS) as ConditionKind[])
        .filter((kind) => model.conditions[kind] > 0)
        .sort((a, b) => model.conditions[b] - model.conditions[a])
        .slice(0, 4)
    : [];
  const claimants = model ? Object.entries(model.claimantCounts).filter(([, count]) => count > 0) : [];
  return (
    <Widget size="large" index={index} label="Claim conditions">
      <WidgetHeader icon={<LockClosed20Filled />} tint="var(--ios-teal)" title={<h2 className="inline">Claim conditions</h2>} subtitle="What recipients must satisfy" />
      {!model ? (
        <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
      ) : (
        <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex flex-col gap-2">
            <div
              role="img"
              aria-label={`${claimPct(model.status.open, model.count).toFixed(0)}% claimable now, ${claimPct(model.status.locked, model.count).toFixed(0)}% time-locked, ${claimPct(model.status.lapsed, model.count).toFixed(0)}% lapsed`}
            >
              <SplitBar index={index} className="h-2.5" parts={CLAIM_STATUSES.map((key) => ({ key, label: CLAIM_STATUS[key].label, value: model.status[key], color: CLAIM_STATUS[key].color }))} />
            </div>
            <dl className="grid grid-cols-3 gap-2">
              {CLAIM_STATUSES.map((key) => (
                <div key={key} className="flex min-w-0 flex-col" title={CLAIM_STATUS[key].note}>
                  <dt className="flex items-center gap-1.5 truncate text-[11px] leading-4 text-tertiary">
                    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: CLAIM_STATUS[key].color }} />
                    <span className="truncate">{CLAIM_STATUS[key].label}</span>
                  </dt>
                  <dd className="text-[17px] leading-6 font-semibold tracking-tight text-heading tabular">{number(model.status[key])}</dd>
                </div>
              ))}
            </dl>
          </div>
          <section aria-label="Recipient conditions" className="flex min-h-0 flex-col gap-2 border-t-[0.5px] border-split pt-3">
            <h3 className="text-[11px] leading-none font-medium text-tertiary">Recipient conditions</h3>
            <ul className="flex flex-col gap-2">
              {kinds.map((kind, order) => (
                <ShareRow key={kind} order={order} index={index} tint="var(--ios-blue)" name={CLAIM_CONDITIONS[kind]} value={number(model.conditions[kind])} share={claimPct(model.conditions[kind], model.count)} />
              ))}
            </ul>
          </section>
          <p className="mt-auto truncate text-[11px] leading-4 text-tertiary tabular" title="Claimants named per balance">
            {claimants.map(([size, count]) => `${size === "1" ? "1 claimant" : `${size} claimants`} ${share(count, model.count)}`).join(" · ")}
            {model.markers > 0 && ` · ${share(model.markers, model.count)} carry a never-claimable marker`}
          </p>
        </div>
      )}
    </Widget>
  );
}
