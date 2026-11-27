"use client";

import { ArrowSwap20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Figure, SplitBar } from "./_markets-parts";
import { HERO, Placeholder, UNIT } from "./_parts";

/** Stellar · medium. Where the loaded trades executed: the classic order book against liquidity pools, as a split bar over both counts. */
export function MarketTapeVenuesWidget({ index, book, pools, loading }: { index?: number; book: number; pools: number; loading: boolean }) {
  const total = book + pools;
  const parts = [
    { key: "book", label: "Order book", value: book, color: "var(--ios-blue)" },
    { key: "pools", label: "Liquidity pools", value: pools, color: "var(--ios-teal)" },
  ];
  return (
    <Widget size="medium" index={index} label="Venues of the loaded trades">
      <WidgetHeader icon={<ArrowSwap20Filled />} tint="var(--ios-teal)" title="Venues" subtitle="Where the loaded trades executed" />
      {loading ? (
        <Placeholder className="mt-auto h-16 w-full rounded-xl" />
      ) : (
        <>
          <dl className="my-auto grid grid-cols-2 gap-3">
            {parts.map((part) => (
              <div key={part.key} className="flex min-w-0 flex-col gap-1">
                <dt className="flex items-center gap-1.5 truncate text-[11px] leading-[18px] text-tertiary">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: part.color }} />
                  {part.label}
                </dt>
                <dd className="flex items-baseline gap-1.5" title={`${number(part.value)} of ${number(total)} loaded trades`}>
                  <Figure value={part.value} className={HERO} />
                  <span className={UNIT}>{total ? `${Math.round((part.value / total) * 100)}%` : "—"}</span>
                </dd>
              </div>
            ))}
          </dl>
          <SplitBar index={index} className="mt-3 h-2.5" parts={parts} />
        </>
      )}
    </Widget>
  );
}
