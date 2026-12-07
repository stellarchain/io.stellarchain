"use client";

import { Trophy20Filled } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useLiveTransactions, useStellar } from "@/components/explorer/stellar-provider";
import { pulseBars, pulseRecords } from "@/lib/overview-pulse";
import { number, shorten, stroopsToXlm } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { HERO, META, UNIT } from "./_parts";

/** Stellar · small. Standout records in the live window: the busiest ledger, the fastest close and the highest fee paid. Tap to page through them; the note opens the record. */
export function LiveRecordsWidget({ index }: { index?: number }) {
  const { ledgers } = useStellar();
  const { transactions } = useLiveTransactions();
  const records = useMemo(() => pulseRecords(pulseBars(ledgers, 60), transactions), [ledgers, transactions]);
  const [page, setPage] = useState(0);
  const pages = [
    {
      label: "Busiest ledger",
      value: records.busiest ? number(records.busiest.operations) : null,
      unit: "ops",
      note: records.busiest ? `#${number(records.busiest.sequence)}` : null,
      href: records.busiest ? `/ledgers/${records.busiest.sequence}` : null,
    },
    {
      label: "Fastest close",
      value: records.fastest ? records.fastest.close!.toFixed(1) : null,
      unit: "sec",
      note: records.fastest ? `#${number(records.fastest.sequence)}` : null,
      href: records.fastest ? `/ledgers/${records.fastest.sequence}` : null,
    },
    {
      label: "Highest fee paid",
      value: records.priciest ? stroopsToXlm(records.priciest.fee_charged) : null,
      unit: "XLM",
      note: records.priciest ? shorten(records.priciest.hash, 6) : null,
      href: records.priciest ? `/transactions/${records.priciest.hash}` : null,
    },
  ];
  const current = pages[page];
  return (
    <Widget size="small" index={index} label="Live window records" pressable onPress={() => setPage((value) => (value + 1) % pages.length)}>
      <WidgetHeader icon={<Trophy20Filled />} tint="var(--ios-indigo)" title="Records" subtitle="Live window" />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={page} className="mt-2.5 flex min-h-0 flex-1 flex-col" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
          <p className="text-[11px] leading-[18px] font-medium text-secondary">{current.label}</p>
          <div className="mt-1 flex items-baseline gap-1">
            <span className={cn(HERO, "truncate tabular")}>{current.value ?? "—"}</span>
            <span className={UNIT}>{current.unit}</span>
          </div>
          {current.href && current.note ? (
            <Link
              href={current.href}
              prefetch={false}
              onClick={(event) => event.stopPropagation()}
              className={cn(META, "mt-1 inline-flex min-h-6 w-fit items-center rounded-sm font-mono text-secondary outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue")}
            >
              {current.note}
            </Link>
          ) : (
            <p className={cn(META, "mt-1")}>No record in this window yet</p>
          )}
        </motion.div>
      </AnimatePresence>
      <div className="mt-auto flex items-center justify-center gap-1" aria-hidden>
        {pages.map((item, i) => (
          <span key={item.label} className={cn("h-1 rounded-full transition-all duration-mid", i === page ? "w-3 bg-ios-indigo" : "w-1 bg-fill")} />
        ))}
      </div>
    </Widget>
  );
}
