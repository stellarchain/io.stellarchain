"use client";

import { TopSpeed20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { FEE_URGENCIES, feeStatsAsOf, groupDigits, readFeeMarket, suggestFees } from "@/lib/fee-market";
import { stroopsToXlm } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";

/**
 * Stellar · medium. A fee to bid per operation at three urgencies, each the
 * higher of the base fee and a percentile of the fees charged in recent
 * ledgers. The rule is printed under the figures; nothing is forecast. When
 * the statistics could not be refreshed, the rule names the time they were read.
 */
export function NetworkFeeSuggestWidget({ index }: { index?: number }) {
  const { fees, feesAt, feesFailed, now, ledgers, error } = useStellar();
  const asOf = feeStatsAsOf({ readAt: feesAt, failed: feesFailed, now });
  const suggestions = useMemo(() => suggestFees(readFeeMarket(fees)), [fees]);
  const loading = !fees && !ledgers.length && !error;
  return (
    <Widget size="medium" index={index} label="Suggested fee">
      <WidgetHeader icon={<TopSpeed20Filled />} tint="var(--ios-pink)" title="Suggested fee" subtitle="Bid per operation, in stroops" />
      <dl className="mt-2.5 grid grid-cols-3 gap-3">
        {FEE_URGENCIES.map((urgency, i) => {
          const suggestion = suggestions?.[i];
          return (
            <div key={urgency.id} className="flex min-w-0 flex-col">
              <dt className="truncate text-[11px] leading-4 text-tertiary">
                {urgency.label} <span className="text-[10px]">· {urgency.level}</span>
              </dt>
              <dd className="truncate text-[20px] leading-7 font-semibold tracking-tight text-heading tabular @max-[419px]:text-[17px]" title={suggestion ? `${suggestion.stroops} stroops` : undefined}>
                {suggestion ? groupDigits(suggestion.stroops) : loading ? <Placeholder className="mt-1 h-5 w-14" /> : "—"}
              </dd>
              <dd className="truncate text-[11px] leading-4 text-tertiary tabular @max-[319px]:text-[10px] @max-[319px]:tracking-tight">{suggestion ? (suggestion.atBase ? "the base fee" : `${stroopsToXlm(suggestion.stroops)} XLM`) : loading ? "Reading" : "Unavailable"}</dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-auto line-clamp-3 text-[11px] leading-4 text-tertiary" title={asOf?.detail}>
        {`The higher of the base fee and the fee charged at that percentile ${asOf ? `as of ${asOf.time}` : "in recent ledgers"}. A bid is a ceiling, not the charge.`}
      </p>
    </Widget>
  );
}
