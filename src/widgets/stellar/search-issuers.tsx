"use client";

import { BuildingBank20Filled } from "@fluentui/react-icons";
import { issuerCount } from "@/lib/search-board";
import { SplitBar } from "./_analytics-parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. How many issuers share the searched asset code, and how many of them anyone actually holds: a bar split between held, empty and unknown issuers. */
export function SearchIssuersWidget({
  index,
  code,
  issuers,
  unavailable = false,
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
  /** The read returned nothing to count: the figure is unknown, not zero. */
  unavailable?: boolean;
  /** Whether further issuers are still to load. */
  more: boolean;
  /** Issuers with at least one trustline, with none, and without statistics. */
  held: number;
  empty: number;
  unknown: number;
  loading: boolean;
}) {
  const count = issuerCount({ loaded: !unavailable, issuers, more });
  const uncounted = loading || count.figure === null;
  return (
    <FigureTile
      index={index}
      label="Issuers"
      icon={<BuildingBank20Filled />}
      tint="var(--ios-blue)"
      title="Issuers"
      subtitle={`Using the code ${code}`}
      figure={reading(count.figure, loading, count.note)}
      unit={count.more ? "and more" : undefined}
      note={loading ? "Reading issuers…" : count.note}
    >
      <SplitBar
        className="mt-auto"
        index={index}
        parts={[
          { label: "Held", value: uncounted ? null : held, tint: "var(--ios-blue)" },
          { label: "Empty", value: uncounted ? null : empty, tint: "var(--ant-color-text-quaternary)" },
          ...(unknown ? [{ label: "Unknown", value: uncounted ? null : unknown, tint: "var(--ios-orange)" }] : []),
        ]}
      />
    </FigureTile>
  );
}
