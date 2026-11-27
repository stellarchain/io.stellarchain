"use client";

import { Checkmark20Filled, Dismiss20Filled, Question20Filled, ShieldCheckmark20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, META } from "./_parts";

/** Stellar · small. Whether the operation's changes were written: a state glyph that pops in, committed or rolled back with its parent transaction, or unknown when the source did not report the result. Unknown is neutral, never red. */
export function OpStateWidget({ index, successful, ledger }: { index?: number; /** Undefined when the source did not report the parent transaction's result. */ successful?: boolean; /** The parent transaction's ledger, once it has loaded. */ ledger?: number | null }) {
  const state = successful === true ? "done" : successful === false ? "failed" : "unknown";
  return (
    <Widget size="small" index={index} label="Operation changes" glow={{ mode: "static", colors: ["#FF453A", "#FF9F0A", "#FF453A"], blur: 18 }} glowActive={state === "failed"}>
      <WidgetHeader
        icon={<ShieldCheckmark20Filled />}
        tint={state === "done" ? "var(--ios-green)" : state === "failed" ? "var(--ios-red)" : "var(--ios-indigo)"}
        title="Changes"
        subtitle={
          ledger ? (
            <>
              Ledger{" "}
              <Link href={`/ledgers/${ledger}`} prefetch={false} className="rounded-sm font-mono text-secondary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                {number(ledger)}
              </Link>
            </>
          ) : (
            "With its transaction"
          )
        }
      />
      <div className="mt-auto flex items-center gap-3 @max-[419px]:gap-2.5">
        <motion.span
          className={cn("grid size-12 shrink-0 place-items-center rounded-full text-[22px] @max-[419px]:size-10 @max-[419px]:text-[19px]", state === "done" ? "bg-ios-green-deep text-white" : state === "failed" ? "bg-ios-red text-white" : "bg-fill-secondary text-secondary")}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: entranceDelay(index), type: "spring", stiffness: 420, damping: 40 }}
        >
          {state === "done" ? <Checkmark20Filled /> : state === "failed" ? <Dismiss20Filled /> : <Question20Filled />}
        </motion.span>
        <div className="min-w-0 leading-tight">
          <div className={cn("truncate text-[17px] font-semibold tracking-tight @max-[419px]:text-[15px]", state === "failed" ? "text-ios-red" : "text-heading")}>{state === "done" ? "Committed" : state === "failed" ? "Rolled back" : "Unknown"}</div>
          <div className="truncate text-[11px] text-tertiary">{state === "unknown" ? "Result not reported" : "Finalized on Stellar"}</div>
        </div>
      </div>
      <p className={cn(META, "mt-auto")}>{state === "done" ? "Written to the ledger" : state === "failed" ? "Nothing was written" : "No rollback is asserted"}</p>
    </Widget>
  );
}
