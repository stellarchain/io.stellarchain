"use client";

import { Receipt20Filled } from "@fluentui/react-icons";
import { formatTransactionFee } from "@/lib/transaction-detail-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Dot, SegmentBar } from "./_records-parts";

/** Resource fee amounts in stroops, as exact integer strings. */
export interface TxSorobanFees {
  inclusionCharged: string;
  nonRefundable: string;
  refundable: string;
  rent: string;
  refunded: string;
}

const xlm = (stroops: string) => formatTransactionFee(stroops) ?? "—";

/** Stellar · medium. Where a Soroban transaction's fee went: the resource fee bid as the figure, and one bar parting it into the inclusion fee, the non-refundable and refundable resource fees that were charged, and the refund. */
export function TxSorobanFeeWidget({ index, bid, fees, className }: { index?: number; /** The resource fee bid in stroops. */ bid: string; fees: TxSorobanFees; className?: string }) {
  const parts = [
    { id: "inclusion", label: "Inclusion", stroops: fees.inclusionCharged, tint: "var(--ios-blue)" },
    { id: "fixed", label: "Non-refundable", stroops: fees.nonRefundable, tint: "var(--ios-purple)" },
    { id: "refundable", label: "Refundable used", stroops: fees.refundable, tint: "var(--ios-pink)" },
    { id: "refund", label: "Refunded", stroops: fees.refunded, tint: "var(--ios-mint)" },
  ];
  return (
    <Widget size="medium" index={index} label="Soroban fee breakdown" className={className}>
      <WidgetHeader icon={<Receipt20Filled />} tint="var(--ios-pink)" title="Resource fee" subtitle={`Charged from execution metadata · includes ${xlm(fees.rent)} XLM rent`} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className="min-w-0 truncate text-[22px] leading-7 font-semibold tracking-tight text-heading tabular">{xlm(bid)}</span>
        <span className="text-[12px] font-medium text-tertiary">XLM bid</span>
      </div>
      <div className="mt-auto flex flex-col gap-2">
        {/* Number() is for the bar's proportions only; the amounts stay exact strings. */}
        <SegmentBar index={index} className="h-2.5" segments={parts.map((part) => ({ id: part.id, label: part.label, value: Number(part.stroops), tint: part.tint }))} />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] leading-none @min-[620px]:grid-cols-4">
          {parts.map((part) => (
            <div key={part.id} className="flex min-w-0 items-center gap-1.5">
              <Dot tint={part.tint} />
              <dt className="min-w-0 truncate text-tertiary">{part.label}</dt>
              <dd className={cn("ml-auto shrink-0 font-semibold text-heading tabular")}>{xlm(part.stroops)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Widget>
  );
}
