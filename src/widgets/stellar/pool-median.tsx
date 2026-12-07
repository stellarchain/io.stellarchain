"use client";

import { DataHistogram20Filled } from "@fluentui/react-icons";
import type { PoolDirectoryRow } from "@/lib/pool-directory";
import { BarStrip, Figure } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. The median estimated liquidity of the priced pools in view, over a strip of every priced pool ranked by size: how top-heavy the view is. */
export function PoolMedianWidget({ index, rows, loading }: { index?: number; rows: PoolDirectoryRow[]; loading: boolean }) {
  const sizes = rows
    .map((row) => row.liquidity)
    .filter((value): value is number => value !== null && value > 0)
    .sort((a, b) => b - a);
  const middle = sizes.length >> 1;
  const median = sizes.length ? (sizes.length % 2 ? sizes[middle] : (sizes[middle - 1] + sizes[middle]) / 2) : null;
  return (
    <FigureTile
      index={index}
      label="Median estimated liquidity of the priced pools"
      icon={<DataHistogram20Filled />}
      tint="var(--ios-indigo)"
      title="Median pool"
      subtitle="Estimated liquidity"
      figure={reading(median, loading, "No priced pool in view")}
      draw={(size) => <Figure value={size} format={{ style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }} className={HERO} />}
      note={loading ? "Reading reserves…" : `${sizes.length} priced, ranked by size`}
    >
      <BarStrip values={sizes.slice(0, 28)} tint="var(--ios-indigo)" index={index} accent={0} className="mt-auto" />
    </FigureTile>
  );
}
