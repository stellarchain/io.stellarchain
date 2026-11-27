"use client";

import { Tag20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder } from "./_parts";
import { SplitBar } from "./_analytics-parts";

/** Stellar · small. Accounts and contracts whose directory label matches the search, split between verified and unverified labels. */
export function SearchLabelsWidget({ index, total, verified, loading, className }: { index?: number; total: number; verified: number; loading: boolean; className?: string }) {
  return (
    <Widget size="small" index={index} label="Directory labels" className={className}>
      <WidgetHeader icon={<Tag20Filled />} tint="var(--ios-indigo)" title="Directory labels" subtitle="Accounts and contracts by name" />
      <div className="mt-2.5">{loading ? <Placeholder className="h-7 w-12" /> : <AnimatedNumber value={total} className={HERO} />}</div>
      <p className={META}>{loading ? "Reading the directory…" : total === 0 ? "No label matches this search" : total === 1 ? "label matches · listed below" : "labels match · listed below"}</p>
      <SplitBar
        className="mt-auto"
        index={index}
        parts={[
          { label: "Verified", value: loading ? null : verified, tint: "var(--ios-green)" },
          { label: "Unverified", value: loading ? null : total - verified, tint: "var(--ios-orange)" },
        ]}
      />
    </Widget>
  );
}
