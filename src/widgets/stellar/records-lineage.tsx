"use client";

import { Flow20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

export interface LineageStep {
  /** What kind of record this step is: Ledger, Transaction, Operation, Effect. */
  label: string;
  /** Its short identifier as shown. */
  value: string;
  /** The exact identifier, for the tooltip. */
  title?: string;
  href?: string;
  /** A note under the identifier, or why the step has no link yet. */
  note?: string;
}

/** Stellar · medium. Where a record sits: the ledger that closed, the transaction inside it, the operation inside that, down to the record on the page, as linked stages on one track. The last stage is the page itself. */
export function RecordsLineageWidget({ index, steps, className }: { index?: number; steps: LineageStep[]; className?: string }) {
  const delay = entranceDelay(index);
  const edge = 50 / steps.length;
  return (
    <Widget size="medium" index={index} label="Record lineage" className={className}>
      <WidgetHeader icon={<Flow20Filled />} tint="var(--ios-teal)" title="Lineage" subtitle="Each record belongs to the one before it" />
      <ol className="relative my-auto grid pt-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        <span aria-hidden className="absolute top-[26px] h-[3px] -translate-y-1/2 rounded-full bg-fill-secondary" style={{ left: `${edge}%`, right: `${edge}%` }} />
        <motion.span
          aria-hidden
          className="absolute top-[26px] h-[3px] origin-left -translate-y-1/2 rounded-full bg-ios-teal"
          style={{ left: `${edge}%`, right: `${edge}%` }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
        {steps.map((step, i) => {
          const current = i === steps.length - 1;
          const body = (
            <>
              <motion.span
                className={cn("relative grid size-9 place-items-center rounded-full text-[11px] font-semibold ring-4 ring-[var(--widget-surface)]", current ? "bg-ios-teal text-white" : "bg-[color-mix(in_oklab,var(--ant-color-text)_14%,var(--widget-surface))] text-heading")}
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: delay + i * 0.05, type: "spring", stiffness: 420, damping: 40 }}
              >
                {i + 1}
              </motion.span>
              <span className="mt-1.5 max-w-full truncate text-[11px] leading-tight text-tertiary">{step.label}</span>
              <span className={cn("max-w-full truncate font-mono text-[12px] leading-tight font-semibold", step.href || current ? "text-heading" : "text-tertiary")} title={step.title}>
                {step.value}
              </span>
              <span className="max-w-full truncate text-[11px] leading-tight text-tertiary">{step.note ?? (current ? "This page" : " ")}</span>
            </>
          );
          return (
            <li key={step.label} className="relative flex min-w-0 flex-col items-center px-1" aria-current={current ? "step" : undefined}>
              {step.href && !current ? (
                <Link href={step.href} prefetch={false} aria-label={`${step.label} ${step.value}`} title={step.title} className="flex max-w-full min-w-0 flex-col items-center rounded-lg outline-none hover:[&>span:nth-child(3)]:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ol>
    </Widget>
  );
}
