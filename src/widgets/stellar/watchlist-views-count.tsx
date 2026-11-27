"use client";

import { Bookmark20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META } from "./_parts";
import { SplitBar } from "./_analytics-parts";

/** Stellar · small. How many views are saved, over a bar split by the part of the explorer each one returns to. */
export function WatchlistViewsCountWidget({ index, total, sections }: { index?: number; total: number; /** Saved views per explorer section, largest first. */ sections: { name: string; count: number }[] }) {
  const tints = ["var(--ios-orange)", "var(--ios-teal)"];
  const lead = sections.slice(0, 2),
    rest = sections.slice(2).reduce((sum, entry) => sum + entry.count, 0);
  return (
    <Widget size="small" index={index} label="Saved view count">
      <WidgetHeader icon={<Bookmark20Filled />} tint="var(--ios-orange)" title="Views kept" subtitle="URL, range and filters" />
      <div className="mt-2.5">
        <AnimatedNumber value={total} className={HERO} />
      </div>
      <p className={META}>{total === 1 ? "view to return to" : "views to return to"}</p>
      <SplitBar
        className="mt-auto"
        index={index}
        parts={
          total
            ? [...lead.map((entry, order) => ({ label: entry.name, value: entry.count, tint: tints[order] })), ...(rest ? [{ label: "Other", value: rest, tint: "var(--ant-color-text-quaternary)" }] : [])]
            : []
        }
        empty="Nothing saved yet"
      />
    </Widget>
  );
}
