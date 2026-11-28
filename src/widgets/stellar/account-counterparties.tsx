"use client";

import { People20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { useState } from "react";
import { Address } from "@/components/explorer/address";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { SegmentBar, type Segment } from "./_accounts-parts";
import { entranceDelay, OpenLink, UNIT } from "./_parts";

const ROWS = 6;

/** Stellar · large. Who an account's loaded payments were with: the split between received and sent, then the other addresses, most frequent first. Hover a side of the split to isolate it. */
export function AccountCounterpartiesWidget({
  index,
  counterparties,
  received,
  sent,
  flowHref,
  subtitle = "Addresses in loaded payment records",
}: {
  index?: number;
  counterparties: { address: string; count: number }[];
  /** Loaded payments that arrived at the account, and that left it. */
  received: number;
  sent: number;
  /** The account's Flow section, where the same payments are weighed by amount. */
  flowHref?: string;
  subtitle?: string;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const top = counterparties.slice(0, ROWS);
  const max = top[0]?.count ?? 1;
  const flow: Segment[] = [
    { key: "received", label: "Received", value: received, color: "var(--ios-green)" },
    { key: "sent", label: "Sent", value: sent, color: "var(--ios-blue)" },
  ];
  return (
    <Widget size="large" index={index} label="Observed counterparties">
      <WidgetHeader icon={<People20Filled />} tint="var(--ios-teal)" title="Observed counterparties" subtitle={subtitle} extra={flowHref ? <OpenLink href={flowHref} label="Open payment flow by amount" /> : undefined} />
      <div className="mt-3 flex items-baseline gap-1.5">
        <AnimatedNumber value={counterparties.length} className="text-[34px] leading-none font-semibold tracking-tight text-heading" />
        <span className={UNIT}>{counterparties.length === 1 ? "address" : "addresses"}</span>
      </div>
      <div className="mt-4 flex flex-col gap-2">
        <SegmentBar segments={flow.filter((side) => side.value > 0)} index={index} focus={focus} onFocus={setFocus} className="h-3" />
        <dl className="flex justify-between gap-3 text-[12px] leading-none">
          {flow.map((side) => (
            <div key={side.key} className={cn("flex items-center gap-1.5 transition-opacity duration-mid", focus && focus !== side.key && "opacity-40")} onMouseEnter={() => setFocus(side.key)} onMouseLeave={() => setFocus(null)}>
              <span className="size-2 rounded-full" style={{ background: side.color }} aria-hidden />
              <dt className="text-secondary">{side.label}</dt>
              <dd className="font-semibold text-heading tabular">{side.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ul className="mt-3 flex min-h-0 flex-1 flex-col" aria-label="Most frequent counterparties">
        {top.map((item, i) => (
          <li key={item.address} className={cn("flex max-h-[46px] min-h-[32px] flex-1 items-center gap-3", i > 0 && "border-t-[0.5px] border-split")}>
            <span className="w-[136px] shrink-0">
              <Address id={item.address} />
            </span>
            <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
              <motion.span
                className="block h-full rounded-full bg-ios-teal"
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(4, (item.count / max) * 100)}%` }}
                transition={{ delay: entranceDelay(index) + i * 0.06, type: "spring", stiffness: 90, damping: 20 }}
              />
            </span>
            <span className="w-8 shrink-0 text-right text-[13px] font-semibold text-heading tabular" title={`In ${item.count} loaded payment${item.count === 1 ? "" : "s"}`}>
              {item.count}
            </span>
          </li>
        ))}
      </ul>
      {counterparties.length > ROWS && <p className="mt-1 text-[11px] leading-[18px] text-tertiary">and {counterparties.length - ROWS} more in the loaded records</p>}
    </Widget>
  );
}
