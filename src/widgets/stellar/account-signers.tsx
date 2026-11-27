"use client";

import { PersonKey20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { Address, isAddress } from "@/components/explorer/address";
import { shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay } from "./_parts";

/** Stellar · medium. The account's heaviest signers. Each bar is the key's weight towards the high threshold: a full bar can change the account alone. The master key is marked. */
export function AccountSignersWidget({ index, signers, master, high }: { index?: number; signers: { key: string; weight: number; type: string }[]; master: string; high: number }) {
  const top = [...signers].sort((a, b) => b.weight - a.weight).slice(0, 3);
  const full = Math.max(high, 1);
  return (
    <Widget size="medium" index={index} label="Signers by weight">
      <WidgetHeader icon={<PersonKey20Filled />} tint="var(--ios-indigo)" title="Signers" subtitle={`${signers.length} key${signers.length === 1 ? "" : "s"} · weight towards the high threshold`} />
      {top.length ? (
        <ul className="mt-auto flex flex-col">
          {top.map((signer, i) => (
            <li key={signer.key} className={cn("flex h-[34px] items-center gap-3", i > 0 && "border-t-[0.5px] border-split")}>
              <span className="flex w-[124px] shrink-0 items-center gap-1.5">
                {isAddress(signer.key) ? <Address id={signer.key} /> : <span className="truncate font-mono text-xs text-secondary">{shorten(signer.key, 4)}</span>}
                {signer.key === master && <span className="shrink-0 rounded-full bg-ios-indigo/15 px-1.5 text-[9px] leading-4 font-semibold text-ios-indigo">master</span>}
              </span>
              <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
                <motion.span
                  className={cn("block h-full rounded-full", !signer.weight ? "bg-transparent" : signer.weight >= full ? "bg-ios-indigo" : "bg-ios-indigo/60")}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(1, signer.weight / full) * 100}%` }}
                  transition={{ delay: entranceDelay(index) + i * 0.08, type: "spring", stiffness: 90, damping: 20 }}
                />
              </span>
              <span className="w-12 shrink-0 text-right text-[13px] font-semibold text-heading tabular" title={`Weight ${signer.weight}; high threshold ${high}`}>
                {signer.weight}
                <span className="text-[11px] font-medium text-tertiary">/{high}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-auto text-[12px] leading-relaxed text-tertiary">The account record lists no signers.</p>
      )}
    </Widget>
  );
}
