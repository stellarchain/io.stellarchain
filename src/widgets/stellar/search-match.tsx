"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META } from "./_parts";
import { kindChip } from "./_analytics-parts";

/** Stellar · medium. The search recognised one exact record: its kind as the hero, its identifier, and the link that opens it, beside the kind's glyph landing with a spring. */
export function SearchMatchWidget({
  index,
  kind,
  identifier,
  note,
  action,
}: {
  index?: number;
  kind: string;
  /** The identifier as the page renders it: an address or a shortened hash. */
  identifier: ReactNode;
  /** What is known about it locally: a directory label, or that the format alone was recognised. */
  note: string;
  /** The link that opens the record. */
  action: ReactNode;
}) {
  const chip = kindChip(kind);
  return (
    <Widget size="medium" index={index} label={`Exact ${kind} match`}>
      <WidgetHeader icon={chip.icon} tint={chip.tint} title={`Exact ${kind} match`} subtitle="Recognised by its format" />
      <div className="mt-2.5 flex min-h-0 flex-1 items-stretch gap-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className={HERO}>{chip.label}</span>
          <div className="mt-1 min-w-0 truncate text-[12px] text-secondary">{identifier}</div>
          <p className={`${META} truncate`}>{note}</p>
          <div className="mt-auto">{action}</div>
        </div>
        <motion.div
          aria-hidden
          className="grid aspect-square h-full max-h-[104px] shrink-0 place-items-center self-center rounded-[28px] text-white [&_svg]:size-11"
          style={{ background: `linear-gradient(145deg, ${chip.tint}, color-mix(in oklab, ${chip.tint}, black 32%))` }}
          initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ delay: entranceDelay(index), type: "spring", stiffness: 220, damping: 16 }}
        >
          {chip.icon}
        </motion.div>
      </div>
    </Widget>
  );
}
