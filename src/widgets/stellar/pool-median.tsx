"use client";

import { DataHistogram20Filled } from "@fluentui/react-icons";
import type { PoolDirectoryRow } from "@/lib/pool-directory";
import { Widget, WidgetHeader } from "@/motion/widget";
import { BarStrip, Figure } from "./_markets-parts";
import { HERO, META, Placeholder } from "./_parts";

/** Stellar · small. The median estimated liquidity of the priced pools in view, over a strip of every priced pool ranked by size: how top-heavy the view is. */
export function PoolMedianWidget({ index, rows, loading }: { index?: number; rows: PoolDirectoryRow[]; loading: boolean }) {
  const sizes = rows
    .map((row) => row.liquidity)
    .filter((value): value is number => value !== null && value > 0)
    .sort((a, b) => b - a);
  const middle = sizes.length >> 1;
  const median = sizes.length ? (sizes.length % 2 ? sizes[middle] : (sizes[middle - 1] + sizes[middle]) / 2) : null;
  return (
    <Widget size="small" index={index} label="Median estimated liquidity of the priced pools">
      <WidgetHeader icon={<DataHistogram20Filled />} tint="var(--ios-indigo)" title="Median pool" subtitle="Estimated liquidity" />
      <div className="mt-2.5 min-w-0">
        {loading ? (
          <Placeholder className="h-7 w-20" />
        ) : median === null ? (
          <span className={HERO}>—</span>
        ) : (
          <Figure value={median} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }} className={HERO} />
        )}
      </div>
      <p className={META}>{loading ? "Reading reserves…" : sizes.length ? `${sizes.length} priced, ranked by size` : "No priced pool in view"}</p>
      <BarStrip values={sizes.slice(0, 28)} tint="var(--ios-indigo)" index={index} accent={0} className="mt-auto" />
    </Widget>
  );
}
