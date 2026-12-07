"use client";

import { Layer20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { SegmentBar, type Segment } from "./_accounts-parts";
import { HERO, META, UNIT } from "./_parts";

/** Stellar · small. What kinds of balance the account holds: native XLM, issued assets and liquidity-pool shares, as one bar split by count. Hover a part to name it. */
export function AccountAssetMixWidget({ index, balances }: { index?: number; balances: BalanceEntry[] }) {
  const [focus, setFocus] = useState<string | null>(null);
  const native = balances.filter((balance) => balance.asset_type === "native").length;
  const pools = balances.filter((balance) => balance.asset_type === "liquidity_pool_shares").length;
  const issued = balances.length - native - pools;
  const segments: Segment[] = [
    { key: "native", label: "Native XLM", value: native, color: "var(--ios-yellow)" },
    { key: "issued", label: "Issued assets", value: issued, color: "var(--ios-teal)" },
    { key: "pools", label: "Pool shares", value: pools, color: "var(--ios-indigo)" },
  ].filter((segment) => segment.value > 0);
  const shown = segments.find((segment) => segment.key === focus) ?? segments.slice().sort((a, b) => b.value - a.value)[0];
  const open = balances.filter((balance) => Number(balance.selling_liabilities ?? 0) > 0 || Number(balance.buying_liabilities ?? 0) > 0).length;
  return (
    <Widget size="small" index={index} label="Balance kinds">
      <WidgetHeader icon={<Layer20Filled />} tint="var(--ios-orange)" title="Balances" subtitle="By kind" />
      <div className="mt-2.5 flex items-baseline gap-1">
        <AnimatedNumber value={balances.length} className={HERO} />
        <span className={UNIT}>{balances.length === 1 ? "balance" : "balances"}</span>
      </div>
      <p className={META}>{open ? `${open} with open offer liabilities` : "No open offer liabilities"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <SegmentBar segments={segments} index={index} focus={focus} onFocus={setFocus} />
        <div className="flex justify-between gap-2 text-[10px] leading-none text-tertiary tabular">
          <span className="truncate">{shown ? shown.label : "Nothing held"}</span>
          <span>{shown ? shown.value : "—"}</span>
        </div>
      </div>
    </Widget>
  );
}
