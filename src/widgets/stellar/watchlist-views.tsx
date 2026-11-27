"use client";

import { Bookmark16Regular, Bookmark20Filled, BookmarkMultiple20Filled, ChevronRight16Regular } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay } from "./_parts";

/** Stellar · medium. The latest saved views as rows that restore them. Deleting a view stays in the sheet below. */
export function WatchlistViewsWidget({ index, views, total }: { index?: number; views: { id: string; name: string; url: string; saved: string }[]; total: number }) {
  return (
    <Widget size="medium" index={index} label="Latest saved views">
      <WidgetHeader icon={<BookmarkMultiple20Filled />} tint="var(--ios-orange)" title="Latest saved views" subtitle={total > views.length ? `Newest ${views.length} of ${total}` : "Restore a URL with its range and filters"} />
      {views.length ? (
        <ul className="mt-1.5 flex min-h-0 flex-1 flex-col justify-center">
          {views.map((view, order) => (
            <motion.li
              key={view.id}
              className={order ? "border-t-[0.5px] border-split" : undefined}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: entranceDelay(index) + order * 0.05, type: "spring", stiffness: 260, damping: 26 }}
            >
              {/* Its name is the whole row (name, URL, date), so it never equals the sheet's bare view-name link. */}
              <NavigationLink href={view.url} className="group/row flex h-9 min-w-0 items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ios-blue">
                <Bookmark16Regular aria-hidden className="shrink-0 text-ios-orange" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-heading">{view.name}</span>
                <span className="hidden min-w-0 max-w-[40%] truncate text-[11px] text-tertiary @min-[420px]:inline">{view.url}</span>
                <span className="shrink-0 text-[11px] text-tertiary tabular">{view.saved}</span>
                <ChevronRight16Regular aria-hidden className="shrink-0 text-tertiary transition-transform duration-mid group-hover/row:translate-x-0.5" />
              </NavigationLink>
            </motion.li>
          ))}
        </ul>
      ) : (
        <div className="mt-2.5 flex min-h-0 flex-1 items-center gap-3 rounded-2xl bg-fill-quaternary px-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ios-orange/15 text-ios-orange" aria-hidden>
            <Bookmark20Filled />
          </span>
          <p className="min-w-0 text-[12px] leading-[17px] text-secondary">
            <span className="block font-semibold text-heading">Nothing saved yet</span>
            Use Save view on an analytics or activity page to keep its URL, range and filters.
          </p>
        </div>
      )}
    </Widget>
  );
}
