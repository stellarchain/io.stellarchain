"use client";

import { Person20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { Address } from "@/components/explorer/address";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { entranceDelay, META } from "./_parts";

/** Stellar · small. One account of a record: its identicon popping in, the address or its label as a link with a copy control, and its exact prefix under it. */
export function RecordsAccountWidget({ index, id, title = "Account", subtitle }: { index?: number; /** Null when the record does not report one. */ id: string | null; title?: string; subtitle?: string }) {
  return (
    <Widget size="small" index={index} label={title}>
      <WidgetHeader icon={<Person20Filled />} tint="var(--ios-indigo)" title={title} subtitle={subtitle} />
      {id ? (
        <>
          <motion.span
            className="mt-auto w-fit rounded-full [&_[data-slot=avatar]]:size-11"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: entranceDelay(index), type: "spring", stiffness: 380, damping: 38 }}
          >
            <AccountIdenticon id={id} size="lg" />
          </motion.span>
          <Address id={id} copy className="mt-2 max-w-full text-heading [&_.font-mono]:text-[15px] [&_.font-mono]:font-semibold [&_[data-slot=avatar]]:hidden" />
          <p className={cn(META, "mt-auto font-mono")} title={id}>
            {id.slice(0, 12)}…
          </p>
        </>
      ) : (
        <>
          <span className="mt-auto text-[28px] leading-none font-semibold tracking-tight text-heading">—</span>
          <p className={cn(META, "mt-auto")}>Not reported by the source</p>
        </>
      )}
    </Widget>
  );
}
