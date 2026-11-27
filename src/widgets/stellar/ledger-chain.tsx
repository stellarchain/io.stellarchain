"use client";

import { Link20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import Link from "next/link";
import { number, shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

/** Stellar · medium. The ledger's place in the chain: the previous ledger, this one and the next as three linked blocks, each with its sequence and the hash that binds it. The neighbours are links. */
export function LedgerChainWidget({ index, sequence, hash, prevHash, hasNext }: { index?: number; sequence: number; hash: string; prevHash?: string; /** Whether a later ledger has closed. */ hasNext: boolean }) {
  const delay = entranceDelay(index);
  const blocks = [
    { key: "prev", role: "Previous", sequence: sequence - 1, hash: prevHash, href: sequence > 3 ? `/ledgers/${sequence - 1}` : null },
    { key: "this", role: "This ledger", sequence, hash, href: null },
    { key: "next", role: "Next", sequence: sequence + 1, hash: undefined, href: hasNext ? `/ledgers/${sequence + 1}` : null },
  ];
  return (
    <Widget size="medium" index={index} label="Ledger chain">
      <WidgetHeader icon={<Link20Filled />} tint="var(--ios-yellow)" title="Chain" subtitle="Each ledger commits to the hash before it" />
      <ol className="relative my-auto grid grid-cols-3 gap-2 pt-2">
        <motion.span aria-hidden className="absolute top-[18px] right-[16.6%] left-[16.6%] h-[2px] origin-left rounded-full bg-fill-secondary" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay, duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
        {blocks.map((block, i) => {
          const current = block.key === "this";
          const body = (
            <>
              <motion.span
                className={cn("relative grid size-9 place-items-center rounded-[10px] text-[11px] font-semibold ring-4 ring-[var(--widget-surface)]", current ? "bg-ios-yellow text-black" : block.href ? "bg-[color-mix(in_oklab,var(--ant-color-text)_14%,var(--widget-surface))] text-heading" : "bg-[color-mix(in_oklab,var(--ant-color-text)_7%,var(--widget-surface))] text-tertiary")}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: delay + i * 0.1, type: "spring", stiffness: 400, damping: 40 }}
              >
                {current ? "#" : i === 0 ? "−1" : "+1"}
              </motion.span>
              <span className="mt-1.5 max-w-full truncate text-[11px] leading-tight text-tertiary">{block.role}</span>
              <span className={cn("max-w-full truncate text-[12px] leading-tight font-semibold tabular", block.href || current ? "text-heading" : "text-tertiary")}>{number(block.sequence)}</span>
              <span className="max-w-full truncate font-mono text-[11px] leading-tight text-tertiary" title={block.hash}>
                {block.hash ? shorten(block.hash, 4) : block.key === "next" ? (hasNext ? "closed" : "not closed yet") : "hash unavailable"}
              </span>
            </>
          );
          return (
            <li key={block.key} className="relative flex min-w-0 flex-col items-center">
              {block.href ? (
                <Link href={block.href} prefetch={false} className="flex max-w-full min-w-0 flex-col items-center rounded-lg outline-none hover:[&>span:nth-child(3)]:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ol>
    </Widget>
  );
}
