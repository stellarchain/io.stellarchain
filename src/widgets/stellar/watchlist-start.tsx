"use client";

import { CompassNorthwest20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay } from "./_parts";
import { kindChip } from "./_analytics-parts";

const PLACES = [
  { kind: "asset", name: "Assets", href: "/assets" },
  { kind: "account", name: "Accounts", href: "/accounts" },
  { kind: "contract", name: "Contracts", href: "/contracts" },
  { kind: "transaction", name: "Transactions", href: "/transactions" },
];

/** Stellar · medium. Where watchable records are found: four tiles that land one after another and open a directory. Any record page has a Watch control. */
export function WatchlistStartWidget({ index }: { index?: number }) {
  return (
    <Widget size="medium" index={index} label="Find something to watch">
      <WidgetHeader icon={<CompassNorthwest20Filled />} tint="var(--ios-teal)" title="Find something to watch" subtitle="Every record page has a Watch control" />
      <ul className="mt-2.5 grid min-h-0 flex-1 grid-cols-4 gap-2">
        {PLACES.map((place, order) => {
          const chip = kindChip(place.kind);
          return (
            <motion.li key={place.kind} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: entranceDelay(index) + order * 0.05, type: "spring", stiffness: 300, damping: 34 }}>
              <NavigationLink
                href={place.href}
                className="group/tile flex h-full min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl bg-fill-quaternary px-0.5 outline-none transition-colors duration-mid hover:bg-fill-tertiary focus-visible:ring-2 focus-visible:ring-ios-blue"
              >
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full text-[17px] text-white transition-transform duration-mid ease-fluid group-hover/tile:scale-110" style={{ background: `color-mix(in oklab, ${chip.tint}, black 18%)` }}>
                  {chip.icon}
                </span>
                <span className="max-w-full truncate text-[10px] leading-[14px] font-medium text-secondary @min-[420px]:text-[11px]">{place.name}</span>
              </NavigationLink>
            </motion.li>
          );
        })}
      </ul>
    </Widget>
  );
}
