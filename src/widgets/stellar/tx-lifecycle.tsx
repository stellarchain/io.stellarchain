"use client";

import { Checkmark16Filled, Dismiss16Filled, Flow20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { entranceDelay, StatusPill } from "./_parts";

/** Stellar · medium. The transaction's path as four stages on a track: signed, included in a ledger (which it links), applied, finalized. A failed transaction turns the applied stage red; finality is separate from success. */
export function TxLifecycleWidget({ index, successful, ledger, signatures, operations, feeBump, className }: { index?: number; successful: boolean; ledger: number; /** Null when the envelope could not be decoded. */ signatures: number | null; operations: number; feeBump: boolean; className?: string }) {
  const stages = [
    { label: "Signed", note: signatures === null ? "Envelope not decoded" : `${signatures} ${signatures === 1 ? "signature" : "signatures"}`, state: "done" as const },
    { label: "Included", note: `#${number(ledger)}`, href: `/ledgers/${ledger}`, state: "done" as const },
    { label: "Applied", note: successful ? `${number(operations)} ${operations === 1 ? "op" : "ops"} committed` : "Rolled back", state: successful ? ("done" as const) : ("failed" as const) },
    { label: "Finalized", note: "By consensus", state: "done" as const },
  ];
  const delay = entranceDelay(index);
  return (
    <Widget size="medium" index={index} label="Transaction lifecycle" className={className}>
      <WidgetHeader
        icon={<Flow20Filled />}
        tint="var(--ios-indigo)"
        title="Lifecycle"
        subtitle={feeBump ? "Fee-bump envelope · execution and finality" : "Execution and finality are separate"}
        extra={<StatusPill tone={successful ? "green" : "red"}>{successful ? "Committed" : "Rolled back"}</StatusPill>}
      />
      <div className="relative my-auto grid grid-cols-4 pt-2">
        <div className="absolute inset-x-[12.5%] top-4 h-[3px] -translate-y-1/2 rounded-full bg-fill-secondary" />
        <motion.div className="absolute top-4 left-[12.5%] h-[3px] -translate-y-1/2 rounded-full bg-ios-green" initial={{ width: 0 }} animate={{ width: "75%" }} transition={{ delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
        {stages.map((stage, i) => (
          <div key={stage.label} className="relative flex min-w-0 flex-col items-center px-1">
            <motion.span
              className={cn("grid size-8 place-items-center rounded-full text-white ring-4 ring-[var(--widget-surface)]", stage.state === "failed" ? "bg-ios-red" : "bg-ios-green-deep")}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: delay + i * 0.05, type: "spring", stiffness: 420, damping: 40 }}
            >
              {stage.state === "failed" ? <Dismiss16Filled /> : <Checkmark16Filled />}
            </motion.span>
            <div className="mt-1.5 max-w-full truncate text-[11px] leading-tight font-medium text-heading">{stage.label}</div>
            {stage.href ? (
              // The note is the link, so its focus ring is drawn outside the text it truncates.
              <Link href={stage.href} prefetch={false} className="max-w-full truncate rounded-sm text-[11px] leading-tight tabular text-tertiary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                {stage.note}
              </Link>
            ) : (
              <div className={cn("max-w-full truncate text-[11px] leading-tight tabular", stage.state === "failed" ? "font-medium text-ios-red" : "text-tertiary")}>{stage.note}</div>
            )}
          </div>
        ))}
      </div>
    </Widget>
  );
}
