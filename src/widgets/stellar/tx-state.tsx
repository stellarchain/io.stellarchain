"use client";

import { Checkmark20Filled, Dismiss20Filled, ShieldCheckmark20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, META } from "./_parts";

/** Stellar · small. Whether the transaction's operations committed: a state glyph that pops in, the outcome in words, and the ledger that finalized it. A failed transaction glows red. */
export function TxStateWidget({ index, successful, ledger, result }: { index?: number; successful: boolean; ledger: number; /** The result code, shown for a failed transaction. */ result?: string | null }) {
  return (
    <Widget size="small" index={index} label="Transaction result" glow={{ mode: "static", colors: ["#FF453A", "#FF9F0A", "#FF453A"], blur: 18 }} glowActive={!successful}>
      <WidgetHeader
        icon={<ShieldCheckmark20Filled />}
        tint={successful ? "var(--ios-green)" : "var(--ios-red)"}
        title="Result"
        subtitle={
          <>
            Ledger{" "}
            <Link href={`/ledgers/${ledger}`} prefetch={false} className="rounded-sm font-mono text-secondary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
              {number(ledger)}
            </Link>
          </>
        }
      />
      <div className="mt-auto flex items-center gap-3 @max-[419px]:gap-2.5">
        <motion.span
          className={cn("grid size-12 shrink-0 place-items-center rounded-full text-[22px] @max-[419px]:size-10 @max-[419px]:text-[19px] text-white", successful ? "bg-ios-green-deep" : "bg-ios-red")}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: entranceDelay(index), type: "spring", stiffness: 420, damping: 40 }}
        >
          {successful ? <Checkmark20Filled /> : <Dismiss20Filled />}
        </motion.span>
        <div className="min-w-0 leading-tight">
          <div className={cn("text-[17px] font-semibold tracking-tight @max-[419px]:text-[15px]", successful ? "text-heading" : "text-ios-red")}>{successful ? "Successful" : "Failed"}</div>
          <div className="truncate text-[11px] text-tertiary">Finalized</div>
        </div>
      </div>
      <p className={cn(META, "mt-auto")} title={result ?? undefined}>
        {successful ? "Operations committed" : result ? <code>{result}</code> : "Operations did not commit"}
      </p>
    </Widget>
  );
}
