"use client";

import { ArrowDownLeft20Filled, ArrowSwap20Filled, ArrowUpRight20Filled, Key20Filled, Link20Filled, Sparkle20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, META } from "./_parts";

/** A glyph and tint per effect family; credits are green, the rest follow their subject. */
function look(type: string, group: string) {
  if (/_credited$/.test(type)) return { icon: <ArrowDownLeft20Filled />, tint: "var(--ios-green)", fill: "bg-ios-green-deep" };
  if (/_debited$/.test(type)) return { icon: <ArrowUpRight20Filled />, tint: "var(--ios-orange)", fill: "bg-ios-orange" };
  if (group === "trading" || group === "pools") return { icon: <ArrowSwap20Filled />, tint: "var(--ios-blue)", fill: "bg-ios-blue" };
  if (group === "trustlines") return { icon: <Link20Filled />, tint: "var(--ios-teal)", fill: "bg-ios-teal" };
  if (group === "accounts" || group === "sponsorship") return { icon: <Key20Filled />, tint: "var(--ios-indigo)", fill: "bg-ios-indigo" };
  return { icon: <Sparkle20Filled />, tint: "var(--ios-purple)", fill: "bg-ios-purple" };
}

/** Stellar · small. What kind of change the effect recorded: a glyph for its family that pops in, its short name, and the change itself (amount, counterparty or asset) when the effect carries one. */
export function EffectKindWidget({ index, label, type, group, children }: { index?: number; /** The short row label, e.g. Credit. */ label: string; /** The source effect type. */ type: string; group: string; /** The change in the effect's own terms. */ children?: ReactNode }) {
  const { icon, tint, fill } = look(type, group);
  return (
    <Widget size="small" index={index} label="Effect kind">
      <WidgetHeader icon={icon} tint={tint} title="Change" subtitle={`${group.charAt(0).toUpperCase()}${group.slice(1)} effect`} />
      <div className="mt-auto flex items-center gap-3 @max-[419px]:gap-2.5">
        <motion.span className={cn("grid size-12 shrink-0 place-items-center rounded-full text-[22px] @max-[419px]:size-10 @max-[419px]:text-[19px] text-white", fill)} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: entranceDelay(index), type: "spring", stiffness: 420, damping: 40 }}>
          {icon}
        </motion.span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[17px] font-semibold tracking-tight @max-[419px]:text-[15px] text-heading">{label}</div>
          <code className="block truncate text-[11px] text-tertiary">{type}</code>
        </div>
      </div>
      <div className={cn(META, "mt-auto min-h-[18px] [&>span]:justify-start")}>{children}</div>
    </Widget>
  );
}
