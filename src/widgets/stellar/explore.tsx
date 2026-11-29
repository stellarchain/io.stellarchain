"use client";

import { Search20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { GlobalSearch } from "@/components/explorer/global-search";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { Widget, WidgetHeader } from "@/motion/widget";

/** Stellar · medium. A search bar that opens the command palette, over shortcut tiles to the main directories; tiles press down on tap. */
export function ExploreWidget({ index, shortcuts }: { index?: number; shortcuts: { label: string; href: string; icon: ReactNode; tint: string }[] }) {
  return (
    <Widget size="medium" index={index} label="Explore Stellar">
      <WidgetHeader icon={<Search20Filled />} tint="var(--ios-blue)" title="Explore" subtitle="Address, hash, ledger, asset or label" />
      <GlobalSearch>
        <button
          type="button"
          className="mt-2.5 flex h-9 w-full min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-fill-tertiary px-3 text-left text-[13px] text-tertiary outline-none transition-colors duration-mid hover:bg-fill-secondary hover:text-secondary focus-visible:ring-2 focus-visible:ring-ios-blue"
        >
          <span className="min-w-0 flex-1 truncate">Search an address, hash, ledger…</span>
          <kbd aria-hidden className="shrink-0 rounded-md bg-fill-secondary px-1.5 font-mono text-[10px] leading-5 text-secondary">
            ⌘K
          </kbd>
        </button>
      </GlobalSearch>
      <div className="mt-auto grid grid-cols-4 gap-2">
        {shortcuts.map((item) => (
          <motion.div key={item.href} whileTap={{ scale: 0.95 }} transition={{ type: "spring", stiffness: 500, damping: 44 }}>
            <NavigationLink
              href={item.href}
              className="flex h-[58px] flex-col justify-between rounded-[12px] bg-fill-tertiary p-2 outline-none @max-[319px]:px-1.5 @max-[319px]:tracking-tight transition-colors duration-mid hover:bg-fill-secondary focus-visible:ring-2 focus-visible:ring-ios-blue"
            >
              <span className="text-[16px] leading-none" style={{ color: item.tint }}>
                {item.icon}
              </span>
              <span className="truncate text-[11px] leading-none font-semibold text-heading">{item.label}</span>
            </NavigationLink>
          </motion.div>
        ))}
      </div>
    </Widget>
  );
}
