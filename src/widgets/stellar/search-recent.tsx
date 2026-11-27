"use client";

import { ChevronRight16Regular, History20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import type { ReactNode } from "react";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META } from "./_parts";
import { KindGlyph } from "./_analytics-parts";

/** Stellar · medium. The records this browser opened from search, newest first: the count as the hero and the latest three as rows that reopen them. */
export function SearchRecentWidget({ index, items }: { index?: number; items: { key: string; href: string; kind: string; label: ReactNode }[] }) {
  return (
    <Widget size="medium" index={index} label="Recent searches">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-orange)" title="Recent searches" subtitle="Stored only in this browser" />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="flex w-[30%] min-w-0 shrink-0 flex-col">
          <AnimatedNumber value={items.length} className={HERO} />
          <p className={META}>{items.length === 1 ? "record opened" : "records opened"}</p>
        </div>
        {items.length ? (
          <ul className="flex min-w-0 flex-1 flex-col justify-center">
            {items.slice(0, 3).map((item, order) => (
              <li key={item.key} className={order ? "border-t-[0.5px] border-split" : undefined}>
                <Link href={item.href} className="group/row flex h-9 min-w-0 items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ios-blue">
                  <KindGlyph kind={item.kind} className="size-6 [&_svg]:size-3.5" />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-heading">{item.label}</span>
                  <ChevronRight16Regular aria-hidden className="shrink-0 text-tertiary transition-transform duration-mid group-hover/row:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="grid min-w-0 flex-1 place-items-center rounded-xl bg-fill-quaternary px-3 text-center text-[11px] leading-[16px] text-tertiary">Records you open from search appear here.</p>
        )}
      </div>
    </Widget>
  );
}
