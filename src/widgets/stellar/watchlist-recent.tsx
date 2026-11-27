"use client";

import { ChevronRight16Regular, Eye20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";
import { KindGlyph, kindChip } from "./_analytics-parts";

export interface WatchedRow {
  key: string;
  href: string;
  kind: string;
  /** The identifier in short form. */
  short: string;
  /** The personal label, when one is set. */
  label?: string;
  /** When it was added, as a short date; watched assets carry none. */
  added?: string;
}

const EMPTY_STEPS = [
  { title: "Open any record", note: "An account, asset, contract or transaction." },
  { title: "Press the star", note: "Every record page has a Watch control beside its title." },
  { title: "Find it here", note: "Newest first, with your own label if you add one." },
];

/** Stellar · large. The records watched most recently, newest first, as rows that slide in and open the record. The full, editable list is the sheet below. */
export function WatchlistRecentWidget({ index, rows, total }: { index?: number; rows: WatchedRow[]; total: number }) {
  return (
    <Widget size="large" index={index} label="Recently watched">
      <WidgetHeader icon={<Eye20Filled />} tint="var(--ios-blue)" title="Recently watched" subtitle={total > rows.length ? `Newest ${rows.length} of ${total}` : "Newest first"} />
      {rows.length ? (
        <ul className="mt-2.5 flex min-h-0 flex-1 flex-col">
          {rows.map((row, order) => (
            <motion.li
              key={row.key}
              className={cn("flex max-h-[52px] min-h-10 flex-1 flex-col", order > 0 && "border-t-[0.5px] border-split")}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: entranceDelay(index) + order * 0.05, type: "spring", stiffness: 260, damping: 26 }}
            >
              {/* Its name is its whole row (label, kind, identifier, date), so it never equals the sheet's bare identifier link. */}
              <NavigationLink
                href={row.href}
                className="group/row flex min-h-0 min-w-0 flex-1 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ios-blue"
              >
                <KindGlyph kind={row.kind} />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-[13px] font-medium text-heading">{row.label || row.short}</span>
                  <span className="truncate text-[11px] text-tertiary">
                    {kindChip(row.kind).label}
                    {row.label ? ` · ${row.short}` : ""}
                  </span>
                </span>
                {row.added && <span className="shrink-0 text-[11px] text-tertiary tabular">{row.added}</span>}
                <ChevronRight16Regular aria-hidden className="shrink-0 text-tertiary transition-transform duration-mid group-hover/row:translate-x-0.5" />
              </NavigationLink>
            </motion.li>
          ))}
        </ul>
      ) : (
        // An empty list still earns its cell: the three steps that fill it.
        <ol className="mt-2.5 flex min-h-0 flex-1 flex-col" aria-label="How to watch a record">
          {EMPTY_STEPS.map((step, order) => (
            <li key={step.title} className={cn("flex min-h-0 flex-1 items-center gap-3", order > 0 && "border-t-[0.5px] border-split")}>
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ios-blue/15 text-[12px] font-semibold text-ios-blue tabular">{order + 1}</span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[13px] font-semibold text-heading">{step.title}</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-tertiary">{step.note}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Widget>
  );
}
