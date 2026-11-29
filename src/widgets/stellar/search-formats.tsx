"use client";

import { Search20Filled, Tag20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, HERO, META } from "./_parts";
import { kindChip } from "./_analytics-parts";

/** What the search recognises, and the shape each identifier takes. */
const FORMATS = [
  { kind: "transaction", name: "Transaction", shape: "64-character hash" },
  { kind: "account", name: "Account", shape: "G… address" },
  { kind: "contract", name: "Contract", shape: "C… or W… address" },
  { kind: "ledger", name: "Ledger", shape: "Sequence number" },
  { kind: "operation", name: "Operation", shape: "Operation ID" },
  { kind: "asset", name: "Asset", shape: "CODE or CODE:ISSUER" },
  { kind: "pool", name: "Pool", shape: "pool:hash" },
  { kind: "label", name: "Label", shape: "A directory name" },
];

/** Stellar · medium. The kinds of identifier the search understands, as a grid of glyphs that land one after another; the kind that matched the current search is lit. */
export function SearchFormatsWidget({ index, active }: { index?: number; /** The kind the current search resolved to. */ active?: string }) {
  const matched = FORMATS.find((format) => format.kind === active);
  return (
    <Widget size="medium" index={index} label="What you can search">
      <WidgetHeader icon={<Search20Filled />} tint="var(--ios-blue)" title="What you can search" subtitle="Paste an identifier or type a name" />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="flex w-[30%] min-w-0 shrink-0 flex-col">
          <span className={HERO}>{FORMATS.length}</span>
          <p className={META}>kinds of identifier</p>
          <p className="mt-auto line-clamp-2 text-[10px] leading-[13px] text-tertiary">{matched ? `This search reads as ${matched.name.toLowerCase()}: ${matched.shape}.` : "Each is recognised by its shape."}</p>
        </div>
        <ul className="grid min-w-0 flex-1 grid-cols-4 grid-rows-2 gap-1.5">
          {FORMATS.map((format, order) => {
            const chip = format.kind === "label" ? { icon: <Tag20Filled />, tint: "var(--ios-indigo)" } : kindChip(format.kind);
            return (
              <motion.li
                key={format.kind}
                title={`${format.name}: ${format.shape}`}
                className={cn("flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl bg-fill-quaternary px-1", active === format.kind && "bg-fill-secondary ring-1 ring-[var(--ant-color-text-tertiary)] ring-inset")}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: entranceDelay(index) + order * 0.04, type: "spring", stiffness: 300, damping: 34 }}
              >
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full text-white [&_svg]:size-3.5" style={{ background: `color-mix(in oklab, ${chip.tint}, black 18%)` }}>
                  {chip.icon}
                </span>
                <span className="max-w-full truncate text-[10px] leading-[13px] font-medium text-secondary">{format.name}</span>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </Widget>
  );
}
