"use client";

import { Star20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META } from "./_parts";
import { SplitBar, kindChip } from "./_analytics-parts";

/** Stellar · small. How many records are watched, over a bar split by the kinds of record that make up the list. */
export function WatchlistCountWidget({ index, total, kinds }: { index?: number; total: number; /** Watched records per kind, largest first. */ kinds: { kind: string; count: number }[] }) {
  const lead = kinds.slice(0, 2),
    rest = kinds.slice(2).reduce((sum, entry) => sum + entry.count, 0);
  return (
    <Widget size="small" index={index} label="Watching">
      <WidgetHeader icon={<Star20Filled />} tint="var(--ios-yellow)" title="Watching" subtitle="Kept in this browser" />
      <div className="mt-2.5">
        <AnimatedNumber value={total} className={HERO} />
      </div>
      <p className={META}>{total === 1 ? "record on the list" : "records on the list"}</p>
      <SplitBar
        className="mt-auto"
        index={index}
        parts={
          total
            ? [...lead.map((entry) => ({ label: kindChip(entry.kind).label, value: entry.count, tint: kindChip(entry.kind).tint })), ...(rest ? [{ label: "Other", value: rest, tint: "var(--ant-color-text-quaternary)" }] : [])]
            : []
        }
        empty="Nothing watched yet"
      />
    </Widget>
  );
}
