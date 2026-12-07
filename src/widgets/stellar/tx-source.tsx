"use client";

import { Person20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { Address } from "@/components/explorer/address";
import { memoReading } from "@/lib/transaction-memo";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay } from "./_parts";
import { FactRow } from "./_records-parts";

/** Stellar · medium. Who sent the transaction: the source account with its identicon as the figure, beside the envelope's sequence number, memo and fee payer as rows. */
export function TxSourceWidget({
  index,
  source,
  sequence,
  memo,
  memoType,
  feePayer,
  feeBump,
}: {
  index?: number;
  source: string;
  /** Null when neither the envelope nor the record carries it. */
  sequence: string | null;
  memo?: string | null;
  memoType?: string | null;
  /** Set when another account paid the fee. */
  feePayer?: string | null;
  feeBump: boolean;
}) {
  const reading = memoReading(memoType, memo);
  const rows: [string, ReactNode][] = [
    ["Sequence", sequence ? <span title={sequence}>{sequence}</span> : "—"],
    [
      "Memo",
      reading.state === "present" ? (
        <span title={`${reading.value ?? "Unavailable"} (${reading.type ?? "type unavailable"})`}>
          {reading.value ?? "Unavailable"} <span className="font-normal text-tertiary">· {reading.type ?? "type unavailable"}</span>
        </span>
      ) : (
        // Only a record that says `none` has no memo; a missing field is unknown.
        <span className="font-normal text-tertiary">{reading.state === "none" ? "none" : "Unavailable"}</span>
      ),
    ],
    ["Fee payer", feePayer ? <Address id={feePayer} className="text-[12px]" /> : <span className="font-normal text-tertiary">the source</span>],
  ];
  return (
    <Widget size="medium" index={index} label="Source account">
      <WidgetHeader icon={<Person20Filled />} tint="var(--ios-indigo)" title="Source" subtitle={feeBump ? "Signed the inner transaction of a fee bump" : "Account the sequence number belongs to"} />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="flex min-w-0 shrink-0 basis-[38%] flex-col gap-2">
          <motion.span
            className="w-fit rounded-full [&_[data-slot=avatar]]:size-11"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 380, damping: 38 }}
          >
            <AccountIdenticon id={source} size="lg" />
          </motion.span>
          <Address id={source} copy className="max-w-full text-heading [&_.font-mono]:text-[15px] [&_.font-mono]:font-semibold [&_[data-slot=avatar]]:hidden" />
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-end">
          {rows.map(([label, value]) => (
            <FactRow key={label} label={label} className="min-h-[26px]">
              {value}
            </FactRow>
          ))}
        </dl>
      </div>
    </Widget>
  );
}
