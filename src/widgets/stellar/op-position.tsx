"use client";

import { NumberSymbol20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { number } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";

/** Stellar · small. The operation's place in its transaction: its position as the figure, over one cell per operation with this one lit. */
export function OpPositionWidget({
  index,
  position,
  total,
  loading,
  href,
}: {
  index?: number;
  /** One-based position encoded in the operation ID; null when it is not a valid position. */
  position: number | null;
  /** Operations in the parent transaction; null until it loads or when it is unavailable. */
  total: number | null;
  loading: boolean;
  /** The parent transaction. */
  href?: string;
}) {
  const known = position !== null && total !== null && position <= total;
  const cells = total === null ? 0 : Math.min(total, 40);
  // Past 40 operations a cell stands for several; the lit one holds this operation.
  const lit = known && total ? Math.min(cells - 1, Math.floor(((position - 1) / total) * cells)) : -1;
  return (
    <Widget size="small" index={index} label="Position in transaction">
      <WidgetHeader icon={<NumberSymbol20Filled />} tint="var(--ios-teal)" title="Position" subtitle="In its transaction" extra={href ? <OpenLink href={href} label="Open the parent transaction" /> : undefined} />
      <div className="mt-2.5 flex items-baseline gap-1">
        <span className={cn(HERO, "tabular")}>{position === null ? "—" : `#${number(position)}`}</span>
        <span className={UNIT}>{loading ? "" : total === null ? "" : `of ${number(total)}`}</span>
      </div>
      <p className={META}>{loading ? "Reading the parent transaction" : total === null ? "Parent transaction unavailable" : position === null ? "Not encoded in this ID" : total === 1 ? "The only operation" : `${number(total)} operations in the transaction`}</p>
      <div className="mt-auto flex h-5 gap-[3px]" aria-hidden>
        {loading ? (
          <Placeholder className="h-full w-full" />
        ) : (
          Array.from({ length: Math.max(1, cells) }, (_, i) => (
            <motion.span
              key={i}
              className={cn("min-w-0 flex-1 rounded-[3px]", i === lit ? "bg-ios-teal" : "bg-fill-secondary")}
              initial={{ scaleY: 0.3, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: entranceDelay(index) + i * 0.02, type: "spring", stiffness: 320, damping: 36 }}
            />
          ))
        )}
      </div>
    </Widget>
  );
}
