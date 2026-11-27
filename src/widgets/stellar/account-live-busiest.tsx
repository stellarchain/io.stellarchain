"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { Address } from "@/components/explorer/address";
import type { ActiveAccount } from "@/lib/record-filters";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Placeholder } from "./_parts";

/** Stellar · medium. The four accounts that submitted the most operations in the live window, each with its count as a bar and its transactions beside it; the rows share the cell's height. */
export function AccountLiveBusiestWidget({ index, sources, loading }: { index?: number; sources: ActiveAccount[]; loading: boolean }) {
  const top = [...sources].sort((a, b) => b.operations - a.operations || b.transactions - a.transactions).slice(0, 4);
  const max = top[0]?.operations || 1;
  return (
    <Widget size="medium" index={index} label="Busiest source accounts in the live window">
      <WidgetHeader icon={<Flash20Filled />} tint="var(--ios-orange)" title="Busiest sources" subtitle="Most operations in the live window" />
      {top.length ? (
        <ul className="mt-1.5 flex min-h-0 flex-1 flex-col">
          {top.map((source, i) => (
            // Keyed by rank: a row keeps its bar while the account in it changes.
            <li key={i} className={cn("flex min-h-[28px] flex-1 items-center gap-3", i > 0 && "border-t-[0.5px] border-split")}>
              <span className="w-[128px] shrink-0">
                <Address id={source.id} />
              </span>
              <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
                <motion.span
                  className="block h-full rounded-full bg-ios-orange"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(4, (source.operations / max) * 100)}%` }}
                  transition={{ type: "spring", stiffness: 90, damping: 20 }}
                />
              </span>
              <span className="shrink-0 text-right text-[13px] font-semibold text-heading tabular">
                {number(source.operations)}
                <span className="ml-1 text-[11px] font-medium text-tertiary">ops</span>
                <span className="ml-2 hidden text-[11px] font-medium text-tertiary min-[420px]:inline">{number(source.transactions)} tx</span>
              </span>
            </li>
          ))}
        </ul>
      ) : loading ? (
        <div className="mt-auto flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Placeholder key={i} className="h-4 w-full" />
          ))}
        </div>
      ) : (
        <p className="mt-auto text-[12px] leading-relaxed text-tertiary">The live window is unavailable, so there is nothing to rank.</p>
      )}
    </Widget>
  );
}
