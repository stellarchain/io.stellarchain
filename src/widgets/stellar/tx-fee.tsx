"use client";

import { Money20Filled } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { formatTransactionFee } from "@/lib/transaction-detail-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META } from "./_parts";
import { Track } from "./_records-parts";

/** Stellar · small. The fee the transaction was charged, in XLM, against the most it offered to pay, as a track; hover the figure for its value then and now. */
export function TxFeeWidget({
  index,
  charged,
  max,
  title = "Fee",
  subtitle = "Charged either way",
  children,
}: {
  index?: number;
  charged: string;
  max?: string | null;
  title?: string;
  subtitle?: string;
  /** The charged fee, rendered by the page with its value-over-time control. */
  children: ReactNode;
}) {
  const paid = /^\d+$/.test(charged) ? Number(charged) : null,
    bid = max && /^\d+$/.test(max) ? Number(max) : null;
  const share = paid !== null && bid ? paid / bid : null;
  return (
    <Widget size="small" index={index} label="Fee charged">
      <WidgetHeader icon={<Money20Filled />} tint="var(--ios-purple)" title={title} subtitle={subtitle} />
      <div className="mt-2.5 min-w-0 truncate text-[20px] leading-7 font-semibold tracking-tight text-heading @max-[419px]:text-[16px] [&_.font-mono]:font-sans">{children}</div>
      <p className={META}>{bid !== null ? `of ${formatTransactionFee(max)} offered` : "Maximum bid not returned"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <Track value={share} tint="var(--ios-purple)" index={index} />
        <div className="flex justify-between text-[11px] leading-none text-tertiary tabular">
          <span>charged</span>
          <span>{share === null ? "—" : `${(share * 100).toFixed(share < 0.1 ? 2 : 1)}% of bid`}</span>
        </div>
      </div>
    </Widget>
  );
}
