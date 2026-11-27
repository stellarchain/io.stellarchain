"use client";

import { Stack20Filled } from "@fluentui/react-icons";
import { number } from "@/lib/stellar-model";
import { transactionOperationType } from "@/lib/transaction-records";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { Dot, SegmentBar } from "./_records-parts";

const TINTS = ["var(--ios-blue)", "var(--ios-purple)", "var(--ios-teal)", "var(--ios-orange)", "var(--ios-pink)", "var(--ios-indigo)"];

/** Stellar · small. How many operations the transaction carries, parted by operation type on one bar, with the leading types named. */
export function TxOperationsWidget({ index, count, types, loading, href = "#operations" }: { index?: number; count: number; /** The type of each returned operation. */ types: string[]; loading: boolean; href?: string }) {
  const groups = [...types.reduce((map, type) => map.set(type, (map.get(type) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([type, total], i) => ({ id: type, label: transactionOperationType(type).label, value: total, tint: TINTS[i % TINTS.length] }));
  return (
    <Widget size="small" index={index} label="Operations">
      <WidgetHeader icon={<Stack20Filled />} tint="var(--ios-teal)" title="Operations" subtitle={groups.length ? `${groups.length} ${groups.length === 1 ? "type" : "types"}` : "In this transaction"} />
      <a href={href} className="mt-2.5 flex w-fit items-baseline gap-1 rounded-md outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue" aria-label={`${number(count)} operations: jump to the list`}>
        <AnimatedNumber value={count} className={HERO} />
        <span className={UNIT}>{count === 1 ? "op" : "ops"}</span>
      </a>
      {loading ? (
        <Placeholder className="mt-auto h-3.5 w-full rounded-full" />
      ) : groups.length ? (
        <div className="mt-auto flex flex-col gap-2">
          <ul className="flex flex-col gap-1">
            {groups.slice(0, 2).map((group) => (
              <li key={group.id} className="flex items-center gap-1.5 text-[11px] leading-none">
                <Dot tint={group.tint} />
                <span className="min-w-0 flex-1 truncate text-secondary">{group.label}</span>
                <span className="font-semibold text-heading tabular">{number(group.value)}</span>
              </li>
            ))}
          </ul>
          <SegmentBar segments={groups} index={index} className="h-2" />
        </div>
      ) : (
        <p className={`${META} mt-auto`}>Operation details unavailable</p>
      )}
    </Widget>
  );
}
