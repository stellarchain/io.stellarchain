"use client";

import { Flash20Filled } from "@fluentui/react-icons";
import { Address } from "@/components/explorer/address";
import type { ActiveAccount } from "@/lib/record-filters";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { Placeholder, Track } from "./_parts";

/** Stellar · medium. The four accounts that submitted the most operations in the live window, each with its count as a bar and its transactions beside it; the rows share the cell's height. */
export function AccountLiveBusiestWidget({ index, sources, loading, idle }: { index?: number; sources: ActiveAccount[]; loading: boolean; /** Why there is nothing to rank. */ idle: string }) {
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
              <Track share={Math.max(0.04, source.operations / max)} tint="var(--ios-orange)" index={index} order={i} className="h-1.5 min-w-0 flex-1" />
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
        <p className="mt-auto text-[12px] leading-relaxed text-tertiary">{idle}</p>
      )}
    </Widget>
  );
}
