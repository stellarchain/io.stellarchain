"use client";

import { DataPie16Regular, DataPie20Filled } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { RecordEmpty } from "@/components/explorer/record-feed";
import type { activityOverviewModel } from "@/lib/activity-overview";
import { formatExactCount } from "@/lib/analytics-aggregates";
import { compact } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { OpenLink, Placeholder } from "./_parts";
import { Dot, SegmentBar } from "./_records-parts";

type Model = ReturnType<typeof activityOverviewModel>;
/** Purple is Soroban's: the Soroban family takes it, the others these in order. */
const TINTS = ["var(--ios-blue)", "var(--ios-teal)", "var(--ios-orange)", "var(--ios-pink)", "var(--ios-indigo)", "var(--ios-mint)", "var(--ios-yellow)"];

/** Stellar · large. The period's transactions by family as one segmented bar over legend rows; hover a share or a row to read its exact count and percentage. */
export function RecordsMixWidget({ index, model, loading, analyticsHref }: { index?: number; model: Model; loading: boolean; analyticsHref: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const others = model.families.filter((family) => family.id !== "soroban");
  const families = model.families.map((family) => ({ ...family, tint: family.id === "soroban" ? "var(--ios-purple)" : TINTS[others.indexOf(family) % TINTS.length], share: family.percentage === "—" ? 0 : parseFloat(family.percentage) }));
  const focus = families.find((family) => family.id === selected) ?? families[0];
  return (
    <Widget size="large" index={index}>
      <WidgetHeader
        icon={<DataPie20Filled />}
        tint="var(--ios-yellow)"
        title={<h2>Transaction mix</h2>}
        subtitle="One family per transaction"
        extra={<OpenLink href={analyticsHref} label="Explore transaction analytics" />}
      />
      {loading ? (
        <div className="mt-3 flex flex-1 flex-col gap-3" role="status" aria-label="Loading transaction mix">
          <Placeholder className="h-9 w-40" />
          <Placeholder className="h-3.5 w-full rounded-full" />
          {Array.from({ length: 6 }, (_, i) => (
            <Placeholder key={i} className="h-5 w-full" />
          ))}
        </div>
      ) : !families.length ? (
        <RecordEmpty title="Mix unavailable" description="Complete period coverage is required." icon={<DataPie16Regular />} className="min-h-0 flex-1 py-6" />
      ) : (
        <>
          <div className="mt-3 h-[46px]">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={focus.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                <div className="flex items-center gap-1.5 text-[11px] leading-[14px] text-tertiary">
                  <Dot tint={focus.tint} className="size-2" />
                  <span className="truncate font-medium text-secondary">{focus.label}</span>
                  <span className="truncate">· {selected ? "of all transactions" : "largest family"}</span>
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-[28px] leading-none font-semibold tracking-tight text-heading tabular">{focus.percentage}</span>
                  <span className="text-[12px] text-tertiary tabular" title={formatExactCount(focus.count)}>
                    {focus.count === null ? "—" : compact(Number(focus.count))} tx
                  </span>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
          <SegmentBar className="mt-3 shrink-0" segments={families.map((family) => ({ id: family.id, label: family.label, value: family.share, tint: family.tint }))} selected={selected} onSelect={setSelected} index={index} />
          <ul className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between" onMouseLeave={() => setSelected(null)}>
            {families.slice(0, 8).map((family, i) => (
              <li
                key={family.id}
                tabIndex={0}
                onMouseEnter={() => setSelected(family.id)}
                onFocus={() => setSelected(family.id)}
                onBlur={() => setSelected(null)}
                aria-label={`${family.label}: ${formatExactCount(family.count)} transactions, ${family.percentage}`}
                className={cn("flex min-h-6 items-center gap-2 rounded-md text-[12px] outline-none transition-opacity duration-200 focus-visible:ring-2 focus-visible:ring-ios-blue", i > 0 && "border-t-[0.5px] border-split", selected && selected !== family.id && "opacity-45")}
              >
                <Dot tint={family.tint} />
                <span className="min-w-0 flex-1 truncate text-secondary">{family.label}</span>
                <span className="shrink-0 text-tertiary tabular" title={formatExactCount(family.count)}>
                  {family.count === null ? "—" : compact(Number(family.count))}
                </span>
                <span className="w-[52px] shrink-0 text-right font-medium text-heading tabular">{family.percentage}</span>
              </li>
            ))}
          </ul>
          {/* A phone's square cell has no room for the note under eight 24px rows. */}
          <p className="mt-1.5 truncate text-[11px] leading-[14px] text-tertiary @max-[419px]:hidden">Several families in one transaction count once, under Mixed operations.</p>
        </>
      )}
    </Widget>
  );
}
