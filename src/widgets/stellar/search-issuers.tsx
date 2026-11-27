"use client";

import { BuildingBank20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { SplitBar } from "./_analytics-parts";

/** Stellar · small. How many issuers share the searched asset code, and how many of them anyone actually holds: a bar split between held, empty and unknown issuers. */
export function SearchIssuersWidget({
  index,
  code,
  issuers,
  more,
  held,
  empty,
  unknown,
  loading,
}: {
  index?: number;
  code: string;
  /** Issuers loaded so far. */
  issuers: number;
  /** Whether further issuers are still to load. */
  more: boolean;
  /** Issuers with at least one trustline, with none, and without statistics. */
  held: number;
  empty: number;
  unknown: number;
  loading: boolean;
}) {
  return (
    <Widget size="small" index={index} label="Issuers">
      <WidgetHeader icon={<BuildingBank20Filled />} tint="var(--ios-blue)" title="Issuers" subtitle={`Using the code ${code}`} />
      <div className="mt-2.5 flex items-baseline gap-1">
        {loading ? <Placeholder className="h-7 w-16" /> : <AnimatedNumber value={issuers} className={HERO} />}
        {!loading && more && <span className={UNIT}>and more</span>}
      </div>
      <p className={META}>{loading ? "Reading issuers…" : more ? "loaded so far · scroll the list for more" : issuers === 1 ? "issuer in total" : "issuers in total"}</p>
      <SplitBar
        className="mt-auto"
        index={index}
        parts={[
          { label: "Held", value: loading ? null : held, tint: "var(--ios-blue)" },
          { label: "Empty", value: loading ? null : empty, tint: "var(--ant-color-text-quaternary)" },
          ...(unknown ? [{ label: "Unknown", value: loading ? null : unknown, tint: "var(--ios-orange)" }] : []),
        ]}
      />
    </Widget>
  );
}
